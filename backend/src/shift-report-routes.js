import { createHash } from 'node:crypto';
import express from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from './db.js';
import { AppError, asyncHandler } from './errors.js';
import { allowRoles, authenticate, getAuthorizedBranches, getOperationalBranchId } from './middleware/auth.js';
import { buildShiftExpectation, calculateShiftFinancials, formatMoneyCents, getSundayWeekStart, manilaBusinessDate, parseMoneyCents, parseSignedMoneyCents, summarizeExpenseAmounts, summarizeProductSales, validateBusinessDate } from './services/shift-reports.js';
import { assertProductDiscrepancies, prepareProductSales } from './services/shift-report-products.js';
import { assertReportConfirmationAccess, buildConfirmationWarnings, requireConfirmationAcknowledgement } from './services/shift-report-confirmation.js';
import { extractSalesImage } from './services/ai/sales-image-extraction.js';
import { summarizeSpreadsheetImportReview } from './services/spreadsheet-import-review.js';
import { summarizeDashboardShiftReports } from './services/shift-report-dashboard.js';

export const shiftReportRouter = Router();
const wrap = asyncHandler;
const moneyInput = z.union([z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/), z.number().finite().nonnegative()]);
const dateTimeInput = z.string().datetime({ offset: true }).optional().nullable();
const expensesInput = z.array(z.object({
  category: z.enum(['transportation','utilities','supplies','emergency_purchases','repairs_maintenance','miscellaneous']),
  description: z.string().trim().min(1).max(240), amount: moneyInput,
  paymentMethod: z.enum(['cash','gcash','maya','card','bank_transfer','other']),
  paymentSource: z.enum(['shift_cash_drawer','branch_bank_account','gcash_wallet','personal_funds','other']),
  notes: z.string().max(1000).optional().nullable(),
})).max(100);
const movementsInput = z.array(z.object({
  movementType: z.enum(['other_inflow','withdrawal_before_count','deposit_before_count','transfer_in','transfer_out']),
  amount: moneyInput, description: z.string().trim().min(1).max(240),
})).max(100);
const adjustmentsInput = z.array(z.object({
  direction: z.enum(['addition','deduction']), amount: moneyInput, description: z.string().trim().min(1).max(240),
})).max(50);
const productSalesInput = z.array(z.object({
  productId: z.string().min(1),
  quantitySold: z.number().int().optional(),
  unitPrice: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/, 'Unit price must be a nonnegative amount with up to two decimal places.'),
  inventoryCounted: z.boolean().optional(),
  kg: z.union([z.string().regex(/^\d{1,7}(?:\.\d{1,3})?$/), z.number().finite().nonnegative()]).nullable().optional(),
  beginningQty: z.number().int().nonnegative().max(999999999).optional(),
  producedQty: z.number().int().nonnegative().max(999999999).optional(),
  pullOutQty: z.number().int().nonnegative().max(999999999).optional(),
  deliveryOutQty: z.number().int().nonnegative().max(999999999).optional(),
  returnsInQty: z.number().int().nonnegative().max(999999999).optional(),
  endingBalance: z.number().int().nonnegative().max(999999999).optional(),
  openingStockSource: z.enum(['manual','previous_shift']).optional(),
  openingStockExplanation: z.string().max(1000).optional().nullable(),
  discrepancyExplanation: z.string().max(1000).optional().nullable(),
})).max(200);
const financialFields = {
  cashSales: moneyInput.optional(), gcashSales: moneyInput.optional(), mayaSales: moneyInput.optional(),
  cardSales: moneyInput.optional(), bankTransferSales: moneyInput.optional(), otherNonCashSales: moneyInput.optional(),
  refunds: moneyInput.optional(), discounts: moneyInput.optional(), cashRefundsPaid: moneyInput.optional(),
  openingCash: moneyInput.optional(), countedClosingCash: moneyInput.nullable().optional(),
  cashierExplanation: z.string().trim().max(2000).optional().nullable(), notes: z.string().max(2000).optional().nullable(),
  shiftStartedAt: dateTimeInput, shiftEndedAt: dateTimeInput,
  expenses: expensesInput.optional(), cashMovements: movementsInput.optional(), salesAdjustments: adjustmentsInput.optional(),
  productSales: productSalesInput.optional(),
};
const draftInput = z.object({ version: z.number().int().positive(), ...financialFields });
const createInput = z.object({
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shiftType: z.enum(['morning','night']), idempotencyKey: z.string().uuid(), branchId: z.string().min(1).optional(),
});
const scheduleInput = z.object({
  shiftReportingStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  morningShiftEnabled: z.boolean(), nightShiftEnabled: z.boolean(),
});
const confirmationInput = z.object({ acknowledged: z.literal(true), explanation: z.string().trim().max(2000).optional().nullable() });
const idParam = z.object({ id: z.string().min(1) });
const reportInclude = {
  branch: { select: { id: true, name: true, code: true, status: true } },
  reporter: { select: { id: true, fullName: true, username: true, role: true } },
  reviewer: { select: { id: true, fullName: true, username: true, role: true } },
  importJob: { select: { id: true, sourceFileName: true, sourceHash: true, sourceRowCount: true, aiMetadata: true, createdAt: true } },
  expenses: { orderBy: { createdAt: 'asc' } },
  cashMovements: { orderBy: { createdAt: 'asc' } },
  salesAdjustments: { orderBy: { createdAt: 'asc' } },
  productSales: { orderBy: { productNameSnapshot: 'asc' } },
  salesImage: { select: { id: true, fileName: true, mimeType: true, uploadedById: true, createdAt: true } },
};

function parseRequest(schema, value, message = 'Request validation failed.') {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(400, message, 'VALIDATION_ERROR');
  return result.data;
}

function requestHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function serializeReport(report) {
  if (!report) return report;
  const { requestHash: _requestHash, ...publicReport } = report;
  const expenses = summarizeExpenseAmounts(report.expenses || []);
  const productSummary = summarizeProductSales(report, report.productSales || []);
  return {
    ...publicReport,
    confirmedBy: report.status === 'approved' ? report.reviewerId : null,
    confirmedAt: report.status === 'approved' ? report.approvedAt : null,
    selfConfirmed: report.status === 'approved' && report.reviewerId === report.reporterId,
    confirmationWarnings: buildConfirmationWarnings(report),
    totalExpenses: formatMoneyCents(expenses.total),
    drawerCashExpenses: formatMoneyCents(expenses.drawer),
    varianceKind: report.cashVariance == null ? null : report.cashVariance.isZero()
      ? 'balanced' : report.cashVariance.isNegative() ? 'shortage' : 'overage',
    ...productSummary,
  };
}

function businessDateRange(start, end) {
  const from = validateBusinessDate(start);
  const until = validateBusinessDate(end);
  until.setUTCDate(until.getUTCDate() + 1);
  return { gte: from, lt: until };
}

const dashboardFinancialReportSelect = {
  id: true, branchId: true, businessDate: true, shiftType: true, status: true, importJobId: true,
  reportedSalesTotal: true, cashSales: true, gcashSales: true, mayaSales: true, cardSales: true,
  bankTransferSales: true, otherNonCashSales: true, cashVariance: true,
  branch: { select: { id: true, name: true } },
  expenses: { select: { amount: true } },
  productSales: { select: { productId: true, productNameSnapshot: true, quantitySold: true, lineTotal: true,
    product: { select: { name: true, category: true, costPrice: true } } } },
};

async function assertImportedDraftReviewable(db, report) {
  if (!report.importJobId) return;
  const [stored] = await db.$queryRaw`SELECT payload FROM spreadsheet_import_jobs WHERE id=${report.importJobId} AND branch_id=${report.branchId}`;
  const payload = stored?.payload;
  if (!payload) throw new AppError(409, 'The source import review record is unavailable. The imported report cannot be submitted or approved.', 'IMPORT_SOURCE_REVIEW_UNAVAILABLE');
  const date = report.businessDate.toISOString().slice(0, 10);
  const sourceRows = payload.rows || [];
  const linkedRows = sourceRows.filter(row => row.businessDate === date && row.shiftType === report.shiftType);
  const linkedWarnings = (payload.warnings || []).filter(warning => linkedRows.some(row => row.sourceSheet === warning.sheet && Number(row.sourceRow) === Number(warning.row)));
  const review = summarizeSpreadsheetImportReview({ rows: linkedRows, warnings: linkedWarnings });
  const pendingCount = linkedRows.filter(row => row.importOutcome?.disposition === 'pending_review').length;
  if (review.blockingRecordCount > 0 || pendingCount > 0) {
    throw new AppError(409, `This imported draft still has ${Math.max(review.blockingRecordCount, pendingCount)} source record(s) requiring review. Correct or resolve the blocking rows before submitting or approving.`, 'IMPORT_VALIDATION_BLOCKED');
  }
}

function summaryMatrix(branches, reports, date) {
  const reportByKey = new Map(reports.map(report => [`${report.branchId}:${report.shiftType}`, report]));
  return branches.flatMap(branch => ['morning','night'].map(shiftType => {
    const enabled = shiftType === 'morning' ? branch.morningShiftEnabled : branch.nightShiftEnabled;
    const report = reportByKey.get(`${branch.id}:${shiftType}`);
    const expectation = branch.status !== 'active'
      ? { status: 'inactive', expected: false, reportId: report?.id ?? null }
      : !enabled
        ? { status: report?.status || 'not_expected', expected: false, reportId: report?.id ?? null }
        : buildShiftExpectation(branch, date, report);
    return { branchId: branch.id, branchName: branch.name, shiftType, ...expectation, submittedAt: report?.submittedAt ?? null };
  }));
}

function approvedSalesCents(reports) {
  return reports.filter(report => report.status === 'approved')
    .reduce((sum, report) => sum + parseMoneyCents(report.reportedSalesTotal.toString(), 'reported sales'), 0n);
}

function expectedReportCount(matrix) {
  return matrix.filter(row => row.expected === true).length;
}

async function assertReportReadAccess(user, report) {
  if (user.role === 'admin') {
    const operationalBranchId = getOperationalBranchId(user);
    if (!operationalBranchId || operationalBranchId !== report.branchId) throw new AppError(403, 'Reports outside your assigned bakery are available only through read-only Branches oversight.', 'BRANCH_FORBIDDEN');
    return;
  }
  if (user.role === 'owner') {
    const operationalBranchId = getOperationalBranchId(user);
    if (!operationalBranchId || operationalBranchId !== report.branchId) throw new AppError(403, 'Branch access denied', 'BRANCH_FORBIDDEN');
    return;
  }
  if (['manager','cashier','production_staff'].includes(user.role) && report.branchId === getOperationalBranchId(user) && report.reporterId === user.sub) return;
  throw new AppError(403, 'Permission denied', 'FORBIDDEN');
}

function assertReportEditAccess(user, report) {
  const operationalBranchId = getOperationalBranchId(user);
  const assignedReport = operationalBranchId && report.branchId === operationalBranchId;
  const ownReport = report.reporterId === user.sub;
  const importedDraftManager = report.importJobId && ['admin','owner'].includes(user.role);
  if (assignedReport && (ownReport || importedDraftManager)) return;
  throw new AppError(403, 'You may only edit shift reports you created for your assigned bakery.', 'BRANCH_FORBIDDEN');
}

async function getReportOr404(id, db = prisma) {
  const report = await db.shiftReport.findUnique({ where: { id }, include: reportInclude });
  if (!report) throw new AppError(404, 'Shift report not found', 'SHIFT_REPORT_NOT_FOUND');
  return report;
}

function safeJsonSnapshot(report) {
  return JSON.parse(JSON.stringify(report));
}

function centsSummary(report) {
  const expense = summarizeExpenseAmounts(report.expenses || []);
  const variance = report.cashVariance == null ? 0n : parseSignedMoneyCents(report.cashVariance.toString(), 'cash variance');
  return { expense, variance };
}

export async function getDashboardShiftReporting(db, branches, businessDate = manilaBusinessDate(), selectedPeriod = null) {
  const start = getSundayWeekStart(businessDate);
  const end = businessDateRange(businessDate, businessDate).lt;
  const branchIds = branches.map(branch => branch.id);
  const where = { ...(branchIds.length ? { branchId: { in: branchIds } } : { branchId: '__no_branch__' }) };
  const [todayReports, weekReports, historicalImportedReports] = await Promise.all([
    db.shiftReport.findMany({ where: { ...where, businessDate: validateBusinessDate(businessDate) }, select: dashboardFinancialReportSelect }),
    db.shiftReport.findMany({ where: { ...where, businessDate: { gte: validateBusinessDate(start), lt: end } }, select: {
      branchId: true, businessDate: true, shiftType: true, status: true, reportedSalesTotal: true, importJobId: true,
      productSales: { select: { lineTotal: true } },
    } }),
    selectedPeriod ? Promise.resolve([]) : db.shiftReport.findMany({ where: { ...where, importJobId: { not: null }, status: { in: ['draft','submitted','under_review','correction_requested','approved'] }, businessDate: { lt: validateBusinessDate(businessDate) } }, select: dashboardFinancialReportSelect }),
  ]);
  const shifts = summaryMatrix(branches, todayReports, businessDate);
  const unconfiguredBranches = branches.filter(branch => !branch.shiftReportingStartDate);
  const expected = expectedReportCount(shifts);
  const approved = todayReports.filter(report => report.status === 'approved');
  const complete = expected > 0 && unconfiguredBranches.length === 0 && shifts.every(shift => ['approved','not_expected','not_expected_yet','inactive'].includes(shift.status));
  const dashboardSummary = summarizeDashboardShiftReports(todayReports);
  const historicalImportSummary = selectedPeriod ? null : summarizeDashboardShiftReports(historicalImportedReports);
  const historicalImportDates = selectedPeriod ? [] : historicalImportedReports.map(report => report.businessDate.toISOString().slice(0, 10)).sort();
  const weekEnd = businessDate;
  const weeklySalesTrend = [];
  for (let cursor = validateBusinessDate(start); cursor <= validateBusinessDate(weekEnd); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const day = cursor.toISOString().slice(0, 10);
    const dayReports = weekReports.filter(report => report.businessDate.toISOString().slice(0, 10) === day);
    const matrix = summaryMatrix(branches, dayReports, day);
    const dayExpected = expectedReportCount(matrix);
    const dayApproved = dayReports.filter(report => report.status === 'approved');
    const daySummary = summarizeDashboardShiftReports(dayReports);
    weeklySalesTrend.push({ businessDate: day, recordedSales: daySummary.financials.recordedSales,
      confirmedSales: daySummary.financials.confirmedSales, provisionalSales: daySummary.financials.provisionalSales,
      provisionalReportCount: daySummary.financials.provisionalReportCount,
      reportCount: daySummary.financials.reportCount,
      approvedSales: formatMoneyCents(approvedSalesCents(dayApproved)),
      expectedShifts: dayExpected, approvedShifts: dayApproved.length,
      complete: dayExpected > 0 && unconfiguredBranches.length === 0 && dayApproved.length >= dayExpected,
      scheduleConfigured: unconfiguredBranches.length === 0 });
  }
  const alerts = [];
  for (const shift of shifts) {
    if (shift.status === 'missing') alerts.push({ id: `missing:${shift.branchId}:${shift.shiftType}`, type: 'missing_report', severity: 'warning', branchId: shift.branchId, branchName: shift.branchName, shiftType: shift.shiftType, title: `Missing ${shift.shiftType} shift report`, detail: `${shift.branchName} has not submitted its expected ${shift.shiftType} shift report.` });
    if (['submitted','under_review'].includes(shift.status)) alerts.push({ id: `review:${shift.reportId}`, type: 'pending_review', severity: 'warning', branchId: shift.branchId, branchName: shift.branchName, shiftType: shift.shiftType, title: 'Shift report awaiting review', detail: `${shift.branchName} · ${shift.shiftType} shift.` });
    if (shift.status === 'correction_requested') alerts.push({ id: `correction:${shift.reportId}`, type: 'correction_requested', severity: 'warning', branchId: shift.branchId, branchName: shift.branchName, shiftType: shift.shiftType, title: 'Shift report correction requested', detail: `${shift.branchName} · ${shift.shiftType} shift.` });
  }
  for (const report of todayReports) {
    if (!report.cashVariance || report.cashVariance.isZero() || ['draft','rejected'].includes(report.status)) continue;
    const kind = report.cashVariance.isNegative() ? 'shortage' : 'overage';
    alerts.push({ id: `variance:${report.id}`, type: `cash_${kind}`, severity: report.status === 'approved' ? 'critical' : 'warning', branchId: report.branchId, branchName: report.branch.name, shiftType: report.shiftType, reportStatus: report.status, title: report.status === 'approved' ? `Approved cash ${kind}` : `Cash ${kind} requiring review`, detail: `${report.branch.name} · ${report.shiftType} · ₱${report.cashVariance.toFixed(2)}. This is an exception for review, not evidence of theft.` });
  }
  const approvedExpenses = approved.reduce((sum, report) => sum + centsSummary(report).expense.total, 0n);
  let periodReporting = null;
  if (selectedPeriod) {
    const granularity = ['daily', 'weekly', 'monthly'].includes(selectedPeriod.granularity) ? selectedPeriod.granularity : 'monthly';
    const from = selectedPeriod.from ? validateBusinessDate(String(selectedPeriod.from)) : null;
    const to = selectedPeriod.to ? validateBusinessDate(String(selectedPeriod.to)) : validateBusinessDate(businessDate);
    if (from && from > to) throw new AppError(400, 'Start date must be on or before end date.', 'INVALID_DATE_RANGE');
    const periodReports = await db.shiftReport.findMany({
      where: {
        ...where,
        status: { in: ['draft','submitted','under_review','correction_requested','approved'] },
        businessDate: { ...(from ? { gte: from } : {}), lte: to },
      },
      select: dashboardFinancialReportSelect,
    });
    const selectedSummary = summarizeDashboardShiftReports(periodReports);
    const importedReports = periodReports.filter(report => Boolean(report.importJobId));
    const importedSummary = summarizeDashboardShiftReports(importedReports);
    const bucketReports = new Map();
    for (const report of periodReports) {
      const reportDate = report.businessDate.toISOString().slice(0, 10);
      const bucketDate = granularity === 'daily'
        ? reportDate
        : granularity === 'weekly'
          ? getSundayWeekStart(reportDate)
          : `${reportDate.slice(0, 7)}-01`;
      const reports = bucketReports.get(bucketDate) || [];
      reports.push(report);
      bucketReports.set(bucketDate, reports);
    }
    const salesTrend = [...bucketReports.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([businessDate, reports]) => {
      const financials = summarizeDashboardShiftReports(reports).financials;
      return {
        businessDate,
        recordedSales: financials.recordedSales,
        confirmedSales: financials.confirmedSales,
        provisionalSales: financials.provisionalSales,
        reportCount: financials.reportCount,
        provisionalReportCount: financials.provisionalReportCount,
      };
    });
    const importedDates = importedReports.map(report => report.businessDate.toISOString().slice(0, 10)).sort();
    periodReporting = {
      granularity,
      businessDateFrom: from?.toISOString().slice(0, 10) || importedDates[0] || null,
      businessDateTo: to.toISOString().slice(0, 10),
      financials: selectedSummary.financials,
      productsSold: selectedSummary.productsSold,
      productSales: selectedSummary.productSales,
      categorySales: selectedSummary.categorySales,
      salesTrend,
      importedReports: {
        businessDateFrom: importedDates[0] || null,
        businessDateTo: importedDates.at(-1) || null,
        financials: importedSummary.financials,
        productsSold: importedSummary.productsSold,
        productSales: importedSummary.productSales,
        categorySales: importedSummary.categorySales,
      },
    };
  }
  return {
    businessDate,
    reporting: { expectedShifts: expected, approvedShifts: approved.length, complete, shifts,
      missingMorningReports: shifts.filter(shift => shift.shiftType === 'morning' && shift.status === 'missing').length,
      missingNightReports: shifts.filter(shift => shift.shiftType === 'night' && shift.status === 'missing').length,
      awaitingReview: todayReports.filter(report => ['submitted','under_review'].includes(report.status)).length,
      correctionRequested: todayReports.filter(report => report.status === 'correction_requested').length,
      scheduleConfigured: unconfiguredBranches.length === 0, unconfiguredBranches },
    financials: { ...dashboardSummary.financials,
      available: true, reportingComplete: complete,
      approvedSales: dashboardSummary.financials.confirmedSales,
      provisionalApprovedSales: dashboardSummary.financials.confirmedSales, approvedExpenses: formatMoneyCents(approvedExpenses),
      reason: unconfiguredBranches.length ? 'Reporting schedules are not configured for every active branch.' : complete ? null : 'One or more expected shifts are missing or not approved.' },
    productsSold: dashboardSummary.productsSold,
    productSales: dashboardSummary.productSales,
    categorySales: dashboardSummary.categorySales,
    ...(!selectedPeriod ? { historicalImports: {
      ...historicalImportSummary,
      businessDateFrom: historicalImportDates[0] || null,
      businessDateTo: historicalImportDates.at(-1) || null,
    } } : {}),
    weeklySalesTrend, alerts,
    ...(periodReporting ? { periodReporting } : {}),
  };
}

// Super Admin is the only role that can configure when a branch starts expecting reports.
shiftReportRouter.put('/branches/:id/shift-reporting-schedule', authenticate, allowRoles('admin'), wrap(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const input = parseRequest(scheduleInput, req.body);
  const startDate = input.shiftReportingStartDate ? validateBusinessDate(input.shiftReportingStartDate) : null;
  const branch = await prisma.$transaction(async tx => {
    const updated = await tx.branch.update({ where: { id }, data: {
      shiftReportingStartDate: startDate,
      morningShiftEnabled: input.morningShiftEnabled,
      nightShiftEnabled: input.nightShiftEnabled,
    } });
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, branchId: id, action: 'branch.shift_reporting_schedule_updated', details: input } });
    return updated;
  });
  res.json(branch);
}));

const reportCreatorRoles = ['admin','owner','manager','cashier','production_staff'];
const reportReaderRoles = [...reportCreatorRoles];
shiftReportRouter.get('/shift-reports/opening-stock', authenticate, allowRoles(...reportCreatorRoles), wrap(async (req, res) => {
  const businessDate = validateBusinessDate(String(req.query.businessDate || ''));
  const shiftType = parseRequest(z.enum(['morning','night']), String(req.query.shiftType || ''));
  const branchId = getOperationalBranchId(req.user);
  if (!branchId) throw new AppError(403, 'This account is not assigned to an active operational bakery. Ask an administrator to configure the account.', 'OPERATIONAL_BRANCH_REQUIRED');
  const authorized = await getAuthorizedBranches(prisma, req.user);
  const branch = authorized.find(item => item.id === branchId);
  if (!branch) throw new AppError(403, 'Branch access denied.', 'BRANCH_FORBIDDEN');
  const priorDate = new Date(businessDate);
  if (shiftType === 'morning') priorDate.setUTCDate(priorDate.getUTCDate() - 1);
  const priorShiftType = shiftType === 'morning' ? 'night' : 'morning';
  const prior = await prisma.shiftReport.findUnique({
    where: { branchId_businessDate_shiftType: { branchId, businessDate: priorDate, shiftType: priorShiftType } },
    include: { productSales: { orderBy: { productNameSnapshot: 'asc' } } },
  });
  res.json({ branch: { id: branch.id, name: branch.name }, businessDate: businessDate.toISOString().slice(0,10), shiftType,
    priorShift: prior ? { id: prior.id, businessDate: prior.businessDate.toISOString().slice(0,10), shiftType: prior.shiftType, status: prior.status } : null,
    source: prior ? 'previous_shift' : 'manual', products: prior ? prior.productSales.map(line => ({ productId: line.productId, productName: line.productNameSnapshot, beginningQty: line.endingBalance, unitPrice: line.unitPrice.toString(), kg: line.kg?.toString() ?? null, openingStockSource: 'previous_shift' })) : [] });
}));

shiftReportRouter.post('/shift-reports', authenticate, allowRoles(...reportCreatorRoles), wrap(async (req, res) => {
  const input = parseRequest(createInput, req.body);
  const branchId = getOperationalBranchId(req.user);
  if (!branchId) throw new AppError(403, 'This account is not assigned to an active operational bakery. Ask an administrator to configure the account.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (input.branchId && input.branchId !== branchId) throw new AppError(403, 'Reports can only be created for your assigned operational bakery.', 'BRANCH_FORBIDDEN');
  const branches = await getAuthorizedBranches(prisma, req.user);
  if (!branches.some(branch => branch.id === branchId)) throw new AppError(403, 'Branch access denied.', 'BRANCH_FORBIDDEN');
  const date = validateBusinessDate(input.businessDate);
  const hash = requestHash({ branchId, reporterId: req.user.sub, businessDate: input.businessDate, shiftType: input.shiftType });
  const idempotent = await prisma.shiftReport.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: reportInclude });
  if (idempotent) {
    if (idempotent.requestHash !== hash) throw new AppError(409, 'Idempotency key was already used for a different shift report.', 'IDEMPOTENCY_CONFLICT');
    await assertReportReadAccess(req.user, idempotent);
    return res.json({ duplicate: true, report: serializeReport(idempotent) });
  }
  try {
    const report = await prisma.$transaction(async tx => {
      const created = await tx.shiftReport.create({ data: { branchId, reporterId: req.user.sub, businessDate: date, shiftType: input.shiftType, idempotencyKey: input.idempotencyKey, requestHash: hash } });
      await tx.shiftReportEvent.create({ data: { reportId: created.id, actorId: req.user.sub, toStatus: 'draft', action: 'draft_created' } });
      return tx.shiftReport.findUnique({ where: { id: created.id }, include: reportInclude });
    }, { isolationLevel: 'Serializable' });
    return res.status(201).json({ duplicate: false, report: serializeReport(report) });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    const existing = await prisma.shiftReport.findUnique({ where: { branchId_businessDate_shiftType: { branchId, businessDate: date, shiftType: input.shiftType } }, include: reportInclude });
    if (existing && existing.reporterId === req.user.sub && ['draft','correction_requested'].includes(existing.status)) return res.json({ duplicate: true, report: serializeReport(existing) });
    throw new AppError(409, 'A report already exists for this branch, business date, and shift.', 'SHIFT_REPORT_EXISTS');
  }
}));

shiftReportRouter.get('/shift-reports/summary', authenticate, allowRoles('admin','owner'), wrap(async (req, res) => {
  const dateText = String(req.query.businessDate || manilaBusinessDate());
  const date = validateBusinessDate(dateText);
  const operationalBranchId = getOperationalBranchId(req.user);
  if (!operationalBranchId) throw new AppError(403, 'This account is not assigned to an active operational bakery. Ask an administrator to configure the account.', 'OPERATIONAL_BRANCH_REQUIRED');
  const branchFilter = { id: operationalBranchId };
  const branches = await prisma.branch.findMany({ where: { status: 'active', ...branchFilter }, orderBy: { name: 'asc' }, select: {
    id: true, name: true, status: true, shiftReportingStartDate: true, morningShiftEnabled: true, nightShiftEnabled: true,
  } });
  const branchIds = branches.map(branch => branch.id);
  const reports = await prisma.shiftReport.findMany({
    where: { businessDate: date, ...(branchIds.length ? { branchId: { in: branchIds } } : { branchId: '__no_branch__' }) },
    include: reportInclude, orderBy: [{ branch: { name: 'asc' } }, { shiftType: 'asc' }],
  });
  const productSalesSummary = reports.reduce((summary, report) => {
    const lines = report.productSales || [];
    const total = lines.reduce((sum, line) => sum + parseSignedMoneyCents(line.lineTotal.toString(), 'product sales'), 0n);
    const quantity = lines.reduce((sum, line) => sum + line.quantitySold, 0);
    summary[report.shiftType] += total;
    summary.total += total;
    summary.productsSold += quantity;
    summary.inventoryDiscrepancies += lines.filter(line => line.inventoryCounted && line.quantitySold < 0).length;
    return summary;
  }, { morning: 0n, night: 0n, total: 0n, productsSold: 0, inventoryDiscrepancies: 0 });
  const shifts = summaryMatrix(branches, reports, dateText);
  const approved = reports.filter(report => report.status === 'approved');
  const reportRequiringReview = reports.filter(report => ['submitted','under_review'].includes(report.status));
  const correctionReports = reports.filter(report => report.status === 'correction_requested');
  const missing = shifts.filter(shift => shift.status === 'missing');
  const incompleteSchedule = branches.filter(branch => !branch.shiftReportingStartDate).map(branch => ({ branchId: branch.id, branchName: branch.name }));
  const approvedExpenses = approved.reduce((sum, report) => sum + centsSummary(report).expense.total, 0n);
  const approvedVariances = approved.reduce((result, report) => {
    const variance = centsSummary(report).variance;
    if (variance < 0n) result.shortage += -variance;
    if (variance > 0n) result.overage += variance;
    return result;
  }, { shortage: 0n, overage: 0n });

  const today = manilaBusinessDate();
  const weekStart = getSundayWeekStart(dateText);
  const weekEnd = dateText > today ? today : dateText;
  const weeklyReports = weekEnd < weekStart ? [] : await prisma.shiftReport.findMany({
    where: { ...(branchIds.length ? { branchId: { in: branchIds } } : { branchId: '__no_branch__' }), businessDate: { gte: validateBusinessDate(weekStart), lt: businessDateRange(weekEnd, weekEnd).lt } },
    select: { branchId: true, businessDate: true, shiftType: true, status: true, reportedSalesTotal: true },
  });
  const weeklySalesTrend = [];
  if (weekEnd >= weekStart) {
    for (let cursor = validateBusinessDate(weekStart); cursor <= validateBusinessDate(weekEnd); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const day = cursor.toISOString().slice(0, 10);
      const dayReports = weeklyReports.filter(report => report.businessDate.toISOString().slice(0, 10) === day);
      const matrix = summaryMatrix(branches, dayReports, day);
      const expected = expectedReportCount(matrix);
      const approvedDay = dayReports.filter(report => report.status === 'approved');
      weeklySalesTrend.push({ businessDate: day, approvedSales: formatMoneyCents(approvedSalesCents(approvedDay)), expectedShifts: expected,
        approvedShifts: approvedDay.length, complete: expected > 0 && approvedDay.length >= expected,
        scheduleConfigured: incompleteSchedule.length === 0 });
    }
  }
  const approvedSales = formatMoneyCents(approvedSalesCents(approved));
  const expectedShifts = expectedReportCount(shifts);
  const complete = expectedShifts > 0 && incompleteSchedule.length === 0 && shifts.every(shift => ['approved','not_expected','not_expected_yet','inactive'].includes(shift.status));
  const approvedShiftCount = reports.filter(report => report.status === 'approved').length;
  const cashAlerts = reports.filter(report => report.cashVariance != null && parseSignedMoneyCents(report.cashVariance.toString(), 'cash variance') !== 0n && !['rejected','draft'].includes(report.status)).map(report => ({
    id: report.id, branchId: report.branchId, branchName: report.branch.name, shiftType: report.shiftType,
    status: report.status, variance: report.cashVariance.toString(), varianceKind: report.cashVariance.isNegative() ? 'shortage' : 'overage',
  }));
  res.json({ businessDate: dateText, weekStart, weekEnd, shifts, reports: reports.map(serializeReport), productSalesSummary: {
    morningSales: formatMoneyCents(productSalesSummary.morning), nightSales: formatMoneyCents(productSalesSummary.night),
    totalSales: formatMoneyCents(productSalesSummary.total), productsSold: productSalesSummary.productsSold,
    inventoryDiscrepancies: productSalesSummary.inventoryDiscrepancies,
  },
    scheduleConfigured: incompleteSchedule.length === 0, unconfiguredBranches: incompleteSchedule,
    reporting: { expectedShifts, approvedShifts: approvedShiftCount, complete, missingMorningReports: missing.filter(row => row.shiftType === 'morning').length,
      missingNightReports: missing.filter(row => row.shiftType === 'night').length,
      reportsSubmitted: reports.filter(report => report.submittedAt != null).length,
      reportsApproved: approved.length, reportsAwaitingReview: reportRequiringReview.length, reportsRequiringCorrection: correctionReports.length },
    financials: { approvedSales: complete ? approvedSales : null, provisionalApprovedSales: approvedSales,
      approvedExpenses: formatMoneyCents(approvedExpenses), confirmedShortages: formatMoneyCents(approvedVariances.shortage),
      confirmedOverages: formatMoneyCents(approvedVariances.overage),
      reportingComplete: complete, reason: incompleteSchedule.length ? 'Reporting schedules are not configured for every active branch.' : complete ? null : 'One or more expected shifts are missing or not approved.' },
    weeklySalesTrend, cashAlerts,
  });
}));

shiftReportRouter.get('/shift-reports/review-queue', authenticate, allowRoles('admin','owner'), wrap(async (req, res) => {
  let where = { status: { in: ['submitted','under_review','correction_requested'] } };
  const operationalBranchId = getOperationalBranchId(req.user);
  if (!operationalBranchId) throw new AppError(403, 'This account is not assigned to an active operational bakery. Ask an administrator to configure the account.', 'OPERATIONAL_BRANCH_REQUIRED');
  where.branchId = operationalBranchId;
  if (req.query.businessDate) where.businessDate = validateBusinessDate(String(req.query.businessDate));
  if (req.query.shiftType) where.shiftType = parseRequest(z.enum(['morning','night']), String(req.query.shiftType));
  if (req.query.status) where.status = parseRequest(z.enum(['submitted','under_review','correction_requested']), String(req.query.status));
  const reports = await prisma.shiftReport.findMany({ where, include: reportInclude, orderBy: [{ businessDate: 'desc' }, { shiftType: 'asc' }], take: 500 });
  res.json(reports.map(serializeReport));
}));

shiftReportRouter.get('/shift-reports', authenticate, allowRoles(...reportReaderRoles), wrap(async (req, res) => {
  let where = {};
  const operationalBranchId = getOperationalBranchId(req.user);
  if (!operationalBranchId) throw new AppError(403, 'This account is not assigned to an active operational bakery. Ask an administrator to configure the account.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (['admin','owner'].includes(req.user.role)) {
    where.branchId = operationalBranchId;
  } else if (['manager','cashier','production_staff'].includes(req.user.role)) {
    where = { branchId: operationalBranchId, reporterId: req.user.sub };
  }
  if (req.query.businessDate) where.businessDate = validateBusinessDate(String(req.query.businessDate));
  if (req.query.from && req.query.to) where.businessDate = businessDateRange(String(req.query.from), String(req.query.to));
  if (req.query.shiftType) where.shiftType = parseRequest(z.enum(['morning','night']), String(req.query.shiftType));
  if (req.query.status) where.status = parseRequest(z.enum(['draft','submitted','under_review','correction_requested','rejected','approved']), String(req.query.status));
  const reports = await prisma.shiftReport.findMany({ where, include: reportInclude, orderBy: [{ businessDate: 'desc' }, { shiftType: 'asc' }], take: 500 });
  res.json(reports.map(serializeReport));
}));

shiftReportRouter.get('/shift-reports/:id/history', authenticate, allowRoles(...reportReaderRoles), wrap(async (req, res) => {
  const report = await getReportOr404(idParam.parse(req.params).id);
  await assertReportReadAccess(req.user, report);
  const [revisions, events] = await Promise.all([
    prisma.shiftReportRevision.findMany({ where: { reportId: report.id }, include: { author: { select: { id: true, fullName: true, role: true } } }, orderBy: [{ revision: 'asc' }, { submittedAt: 'asc' }] }),
    prisma.shiftReportEvent.findMany({ where: { reportId: report.id }, include: { actor: { select: { id: true, fullName: true, role: true } } }, orderBy: { createdAt: 'asc' } }),
  ]);
  res.json({ revisions, events: events.map(event => {
    const isConfirmation = ['approved', 'self_confirmed'].includes(event.action);
    return {
      ...event,
      confirmedBy: isConfirmation ? event.actorId : null,
      confirmedAt: isConfirmation ? event.createdAt : null,
      selfConfirmed: event.action === 'self_confirmed',
    };
  }) });
}));

shiftReportRouter.post('/shift-reports/:id/sales-image/extract', authenticate, allowRoles(...reportCreatorRoles), wrap(async (req,res) => {
  const id = idParam.parse(req.params).id;
  const report = await getReportOr404(id);
  await assertReportReadAccess(req.user, report);
  assertReportEditAccess(req.user, report);
  if (!['draft','correction_requested'].includes(report.status)) throw new AppError(409, 'Sales extraction is only available for a draft report.', 'INVALID_SHIFT_TRANSITION');
  const image = await prisma.shiftReportImage.findUnique({ where: { reportId: id }, select: { mimeType: true, data: true } });
  if (!image) throw new AppError(404, 'Attach a sales image before requesting extraction.', 'SALES_IMAGE_REQUIRED');
  const catalog = await prisma.product.findMany({ where: { status: 'active', OR: [{ branchId: null }, { branchId: report.branchId }] }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  await prisma.shiftReportEvent.create({ data: { reportId: id, actorId: req.user.sub, fromStatus: report.status, toStatus: report.status, action: 'sales_image_extraction_requested', revision: report.revision } });
  const extraction = await extractSalesImage({ image: Buffer.from(image.data), mimeType: image.mimeType, catalog });
  const unresolved = extraction.products.filter(item => !['exact','normalized'].includes(item.match.status));
  const warnings = unresolved.map(item => `${item.productName}: ${item.match.status === 'ambiguous' || item.match.status === 'suggested' ? 'choose the correct bakery catalog product before applying this row.' : 'no matching active bakery product was found; choose a product or remove this row.'}`);
  res.set('Cache-Control', 'no-store').json({ ...extraction, warnings: [...extraction.warnings, ...warnings] });
}));

function imageSignatureMatches(mimeType, data) {
  if (!Buffer.isBuffer(data)) return false;
  if (mimeType === 'image/jpeg') return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (mimeType === 'image/png') return data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (mimeType === 'image/webp') return data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

function requestedFileName(req) {
  let value = req.get('x-file-name') || 'sales-image';
  try { value = decodeURIComponent(value); } catch { /* keep the supplied name for normalization */ }
  return value.normalize('NFKC').replace(/[\\/\u0000-\u001f\u007f]/g, '_').slice(0, 180) || 'sales-image';
}

shiftReportRouter.put('/shift-reports/:id/sales-image', authenticate, allowRoles(...reportCreatorRoles), express.raw({ type: ['image/jpeg','image/png','image/webp'], limit: '10mb' }), wrap(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const report = await getReportOr404(id);
  await assertReportReadAccess(req.user, report);
  assertReportEditAccess(req.user, report);
  if (!['draft','correction_requested'].includes(report.status)) throw new AppError(409, 'Sales images can only be attached to draft or correction-requested reports.', 'INVALID_SHIFT_TRANSITION');
  if (!imageSignatureMatches(req.get('content-type')?.split(';')[0], req.body)) throw new AppError(400, 'Choose a valid JPG, PNG, or WebP image.', 'INVALID_SALES_IMAGE');
  const fileName = requestedFileName(req);
  const mimeType = req.get('content-type').split(';')[0];
  await prisma.$transaction(async tx => {
    await tx.shiftReportImage.upsert({
      where: { reportId: id },
      create: { reportId: id, uploadedById: req.user.sub, fileName, mimeType, data: req.body },
      update: { uploadedById: req.user.sub, fileName, mimeType, data: req.body, createdAt: new Date() },
    });
    await tx.shiftReportEvent.create({ data: { reportId: id, actorId: req.user.sub, fromStatus: report.status, toStatus: report.status, action: 'sales_image_uploaded', revision: report.revision } });
  }, { isolationLevel: 'Serializable' });
  res.status(201).json({ reportId: id, fileName, mimeType });
}));

shiftReportRouter.get('/shift-reports/:id/sales-image', authenticate, allowRoles(...reportReaderRoles), wrap(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const report = await getReportOr404(id);
  await assertReportReadAccess(req.user, report);
  const image = await prisma.shiftReportImage.findUnique({ where: { reportId: id } });
  if (!image) throw new AppError(404, 'This shift report has no sales image.', 'SALES_IMAGE_NOT_FOUND');
  res.type(image.mimeType).set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(image.fileName)}`).send(Buffer.from(image.data));
}));

shiftReportRouter.delete('/shift-reports/:id/sales-image', authenticate, allowRoles(...reportCreatorRoles), wrap(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const report = await getReportOr404(id);
  await assertReportReadAccess(req.user, report);
  assertReportEditAccess(req.user, report);
  if (!['draft','correction_requested'].includes(report.status)) throw new AppError(409, 'Sales images can only be removed from draft or correction-requested reports.', 'INVALID_SHIFT_TRANSITION');
  await prisma.$transaction(async tx => {
    await tx.shiftReportImage.deleteMany({ where: { reportId: id } });
    await tx.shiftReportEvent.create({ data: { reportId: id, actorId: req.user.sub, fromStatus: report.status, toStatus: report.status, action: 'sales_image_removed', revision: report.revision } });
  }, { isolationLevel: 'Serializable' });
  res.status(204).end();
}));

shiftReportRouter.get('/shift-reports/:id', authenticate, allowRoles(...reportReaderRoles), wrap(async (req, res) => {
  const report = await getReportOr404(idParam.parse(req.params).id);
  await assertReportReadAccess(req.user, report);
  res.json(serializeReport(report));
}));

shiftReportRouter.get('/shift-reports/:id/import-source', authenticate, allowRoles(...reportReaderRoles), wrap(async (req,res)=>{
  const report=await getReportOr404(idParam.parse(req.params).id);
  await assertReportReadAccess(req.user,report);
  if(!report.importJobId) throw new AppError(404,'This Shift Report was not created from a spreadsheet import.','IMPORT_SOURCE_NOT_FOUND');
  const job=await prisma.spreadsheetImportJob.findUnique({where:{id:report.importJobId},select:{id:true,branchId:true,sourceFileName:true,sourceHash:true,sourceRowCount:true,status:true,aiMetadata:true,createdAt:true,payload:true}});
  if(!job||job.branchId!==report.branchId) throw new AppError(409,'The import source link is inconsistent with this bakery report.','IMPORT_SOURCE_BRANCH_MISMATCH');
  const sourceDate=report.businessDate.toISOString().slice(0,10);
  const rows=(job.payload?.rows||[]).filter(row=>row.businessDate===sourceDate&&row.shiftType===report.shiftType);
  const offset=Math.max(0,Math.min(rows.length,Number(req.query.offset)||0));
  const limit=Math.max(1,Math.min(250,Number(req.query.limit)||100));
  const reviewSummary=job.payload?.importResults?.reviewSummary||job.payload?.reviewSummary||null;
  res.json({job:{id:job.id,sourceFileName:job.sourceFileName,sourceHash:job.sourceHash,sourceRowCount:job.sourceRowCount,status:job.status,aiMetadata:job.aiMetadata,createdAt:job.createdAt,reviewSummary},total:rows.length,offset,limit,rows:rows.slice(offset,offset+limit)});
}));

shiftReportRouter.put('/shift-reports/:id/draft', authenticate, allowRoles(...reportReaderRoles), wrap(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const input = parseRequest(draftInput, req.body);
  const prior = await getReportOr404(id);
  await assertReportReadAccess(req.user, prior);
  assertReportEditAccess(req.user, prior);
  if (!['draft','correction_requested'].includes(prior.status)) throw new AppError(409, 'Only draft or correction-requested reports can be edited.', 'INVALID_SHIFT_TRANSITION');
  if (input.version !== prior.version) throw new AppError(409, 'This report changed in another request. Refresh before saving.', 'SHIFT_REPORT_VERSION_CONFLICT');
  if (input.shiftStartedAt && input.shiftEndedAt && new Date(input.shiftEndedAt) < new Date(input.shiftStartedAt)) throw new AppError(400, 'Shift end time must be after its start time.', 'INVALID_SHIFT_TIME');
  const expenses = input.expenses ?? prior.expenses;
  const movements = input.cashMovements ?? prior.cashMovements;
  const adjustments = input.salesAdjustments ?? prior.salesAdjustments;
  const financials = calculateShiftFinancials({ ...prior, ...input }, expenses, movements, adjustments);
  const report = await prisma.$transaction(async tx => {
    const preparedProductSales = input.productSales === undefined
      ? null
      : await prepareProductSales(tx, prior.branchId, input.productSales, prior);
    const where = { id, version: input.version, status: prior.status };
    if (!(prior.importJobId && ['admin','owner'].includes(req.user.role) && prior.branchId === getOperationalBranchId(req.user))) where.reporterId = req.user.sub;
    const changed = await tx.shiftReport.updateMany({ where, data: {
      cashSales: input.cashSales ?? prior.cashSales, gcashSales: input.gcashSales ?? prior.gcashSales,
      mayaSales: input.mayaSales ?? prior.mayaSales, cardSales: input.cardSales ?? prior.cardSales,
      bankTransferSales: input.bankTransferSales ?? prior.bankTransferSales, otherNonCashSales: input.otherNonCashSales ?? prior.otherNonCashSales,
      refunds: input.refunds ?? prior.refunds, discounts: input.discounts ?? prior.discounts,
      cashRefundsPaid: input.cashRefundsPaid ?? prior.cashRefundsPaid, openingCash: input.openingCash ?? prior.openingCash,
      countedClosingCash: input.countedClosingCash === undefined ? prior.countedClosingCash : input.countedClosingCash,
      expectedClosingCash: financials.expectedClosingCash, cashVariance: financials.cashVariance,
      reportedSalesTotal: financials.reportedSalesTotal, cashierExplanation: input.cashierExplanation ?? prior.cashierExplanation,
      notes: input.notes === undefined ? prior.notes : input.notes,
      shiftStartedAt: input.shiftStartedAt === undefined ? prior.shiftStartedAt : input.shiftStartedAt,
      shiftEndedAt: input.shiftEndedAt === undefined ? prior.shiftEndedAt : input.shiftEndedAt,
      version: { increment: 1 },
    } });
    if (changed.count !== 1) throw new AppError(409, 'This report changed in another request. Refresh before saving.', 'SHIFT_REPORT_VERSION_CONFLICT');
    if (input.expenses) {
      await tx.shiftExpense.deleteMany({ where: { reportId: id } });
      if (input.expenses.length) await tx.shiftExpense.createMany({ data: input.expenses.map(expense => ({ ...expense, amount: String(expense.amount), reportId: id })) });
    }
    if (input.cashMovements) {
      await tx.shiftCashMovement.deleteMany({ where: { reportId: id } });
      if (input.cashMovements.length) await tx.shiftCashMovement.createMany({ data: input.cashMovements.map(movement => ({ ...movement, amount: String(movement.amount), reportId: id })) });
    }
    if (input.salesAdjustments) {
      await tx.shiftSalesAdjustment.deleteMany({ where: { reportId: id } });
      if (input.salesAdjustments.length) await tx.shiftSalesAdjustment.createMany({ data: input.salesAdjustments.map(adjustment => ({ ...adjustment, amount: String(adjustment.amount), reportId: id })) });
    }
    if (preparedProductSales) {
      await tx.shiftReportProductSale.deleteMany({ where: { reportId: id } });
      if (preparedProductSales.length) await tx.shiftReportProductSale.createMany({ data: preparedProductSales.map(line => ({ ...line, reportId: id })) });
      for (const line of preparedProductSales.filter(item => item.openingStockSource === 'manual')) {
        await tx.shiftReportEvent.create({ data: { reportId: id, actorId: req.user.sub, fromStatus: prior.status, toStatus: prior.status, action: 'opening_stock_entered', note: `${line.productNameSnapshot}: ${line.beginningQty} units. ${line.openingStockExplanation}`, revision: prior.revision } });
      }
    }
    await tx.shiftReportEvent.create({ data: { reportId: id, actorId: req.user.sub, fromStatus: prior.status, toStatus: prior.status, action: 'draft_updated', revision: prior.revision } });
    return tx.shiftReport.findUnique({ where: { id }, include: reportInclude });
  }, { isolationLevel: 'Serializable' });
  res.json(serializeReport(report));
}));

shiftReportRouter.post('/shift-reports/:id/submit', authenticate, allowRoles(...reportReaderRoles), wrap(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const prior = await getReportOr404(id);
  await assertReportReadAccess(req.user, prior);
  assertReportEditAccess(req.user, prior);
  if (!['draft','correction_requested'].includes(prior.status)) throw new AppError(409, 'This report cannot be submitted in its current status.', 'INVALID_SHIFT_TRANSITION');
  await assertImportedDraftReviewable(prisma, prior);
  assertProductDiscrepancies(prior.productSales || []);
  if (prior.countedClosingCash == null) throw new AppError(400, 'Enter the actual counted closing cash before submitting.', 'CLOSING_COUNT_REQUIRED');
  const financials = calculateShiftFinancials(prior, prior.expenses, prior.cashMovements, prior.salesAdjustments);
  if (financials.varianceKind !== 'balanced' && (prior.cashierExplanation || '').trim().length < 3) throw new AppError(400, 'Explain the cash variance before submitting.', 'CASH_EXPLANATION_REQUIRED');
  const now = new Date();
  const report = await prisma.$transaction(async tx => {
    const where = { id, version: prior.version, status: prior.status };
    if (!(prior.importJobId && ['admin','owner'].includes(req.user.role) && prior.branchId === getOperationalBranchId(req.user))) where.reporterId = req.user.sub;
    const changed = await tx.shiftReport.updateMany({ where, data: {
      status: 'submitted', submittedAt: now, reviewerId: null, approvedAt: null, correctionRequestedAt: null, rejectedAt: null,
      reportedSalesTotal: financials.reportedSalesTotal, expectedClosingCash: financials.expectedClosingCash,
      cashVariance: financials.cashVariance, version: { increment: 1 },
    } });
    if (changed.count !== 1) throw new AppError(409, 'This report changed in another request. Refresh before submitting.', 'SHIFT_REPORT_VERSION_CONFLICT');
    const updated = await tx.shiftReport.findUnique({ where: { id }, include: reportInclude });
    const revision = prior.revision + 1;
    await tx.shiftReport.update({ where: { id }, data: { revision } });
    await tx.shiftReportRevision.create({ data: { reportId: id, revision, authorId: req.user.sub, snapshotKind: 'submitted', snapshot: safeJsonSnapshot(serializeReport({ ...updated, revision })) } });
    await tx.shiftReportEvent.create({ data: { reportId: id, actorId: req.user.sub, fromStatus: prior.status, toStatus: 'submitted', action: prior.status === 'correction_requested' ? 'resubmitted' : 'submitted', revision } });
    return tx.shiftReport.findUnique({ where: { id }, include: reportInclude });
  }, { isolationLevel: 'Serializable' });
  res.json(serializeReport(report));
}));

shiftReportRouter.post('/shift-reports/:id/confirm', authenticate, allowRoles('admin','owner'), wrap(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const input = parseRequest(confirmationInput, req.body);
  const prior = await getReportOr404(id);
  const selfConfirmed = assertReportConfirmationAccess(req.user, prior);
  if (prior.status !== 'submitted') throw new AppError(409, 'Only a submitted report can be self-confirmed.', 'INVALID_SHIFT_TRANSITION');
  await assertImportedDraftReviewable(prisma, prior);
  const warnings = buildConfirmationWarnings(prior);
  const explanation = requireConfirmationAcknowledgement(input, warnings);
  const now = new Date();
  const report = await prisma.$transaction(async tx => {
    if (selfConfirmed) {
      const changed = await tx.shiftReport.updateMany({ where: {
        id, branchId: getOperationalBranchId(req.user), reporterId: req.user.sub, version: prior.version, status: 'submitted',
      }, data: {
        status: 'approved', reviewerId: req.user.sub, approvedAt: now, version: { increment: 1 },
      } });
      if (changed.count !== 1) throw new AppError(409, 'This report changed or was already confirmed. Refresh before continuing.', 'SHIFT_REPORT_VERSION_CONFLICT');
    } else {
      const started = await tx.shiftReport.updateMany({ where: {
        id, branchId: getOperationalBranchId(req.user), reporterId: { not: req.user.sub }, version: prior.version, status: 'submitted',
      }, data: { status: 'under_review', version: { increment: 1 } } });
      if (started.count !== 1) throw new AppError(409, 'This report changed or was already confirmed. Refresh before continuing.', 'SHIFT_REPORT_VERSION_CONFLICT');
      await tx.shiftReportEvent.create({ data: {
        reportId: id, actorId: req.user.sub, fromStatus: 'submitted', toStatus: 'under_review',
        action: 'review_started', note: 'Independent review started as part of the explicit confirmation action.', revision: prior.revision,
      } });
      const approved = await tx.shiftReport.updateMany({ where: {
        id, branchId: getOperationalBranchId(req.user), reporterId: { not: req.user.sub }, version: prior.version + 1, status: 'under_review',
      }, data: { status: 'approved', reviewerId: req.user.sub, approvedAt: now, version: { increment: 1 } } });
      if (approved.count !== 1) throw new AppError(409, 'This report changed during independent confirmation. Refresh before continuing.', 'SHIFT_REPORT_VERSION_CONFLICT');
    }
    const updated = await tx.shiftReport.findUnique({ where: { id }, include: reportInclude });
    await tx.shiftReportRevision.create({ data: {
      reportId: id, revision: prior.revision, authorId: req.user.sub, snapshotKind: 'approved',
      snapshot: safeJsonSnapshot(serializeReport(updated)),
    } });
    await tx.shiftReportEvent.create({ data: {
      reportId: id, actorId: req.user.sub, fromStatus: selfConfirmed ? 'submitted' : 'under_review', toStatus: 'approved',
      action: selfConfirmed ? 'self_confirmed' : 'approved',
      note: explanation || `${selfConfirmed ? 'Self-confirmation' : 'Independent confirmation'} acknowledged; no material discrepancies were reported.`, revision: prior.revision,
    } });
    return tx.shiftReport.findUnique({ where: { id }, include: reportInclude });
  }, { isolationLevel: 'Serializable' });
  res.json(serializeReport(report));
}));

async function reviewTransition(req, res, id, action) {
  const prior = await getReportOr404(id);
  await assertReportReadAccess(req.user, prior);
  if (prior.reporterId === req.user.sub) throw new AppError(403, 'A reporter cannot review or approve their own shift report.', 'SELF_APPROVAL_FORBIDDEN');
  if (action === 'approve') await assertImportedDraftReviewable(prisma, prior);
  const now = new Date();
  let nextStatus; let note = null;
  if (action === 'review') {
    if (prior.status !== 'submitted') throw new AppError(409, 'Only submitted reports can enter review.', 'INVALID_SHIFT_TRANSITION');
    nextStatus = 'under_review';
  } else if (action === 'approve') {
    if (prior.status !== 'under_review') throw new AppError(409, 'Begin report review before approval.', 'INVALID_SHIFT_TRANSITION');
    nextStatus = 'approved';
  } else {
    const reasonInput = z.object({ reason: z.string().trim().min(3).max(2000) }).safeParse(req.body);
    if (!['correction','reject'].includes(action) || !reasonInput.success) throw new AppError(400, 'A correction or rejection reason is required.', 'REVIEW_REASON_REQUIRED');
    note = reasonInput.data.reason;
    const allowedPrior = action === 'correction' ? ['submitted','under_review','approved'] : ['submitted','under_review'];
    if (!allowedPrior.includes(prior.status)) throw new AppError(409, 'This report cannot be changed from its current status.', 'INVALID_SHIFT_TRANSITION');
    nextStatus = action === 'correction' ? 'correction_requested' : 'rejected';
  }
  const report = await prisma.$transaction(async tx => {
    const changed = await tx.shiftReport.updateMany({ where: { id, version: prior.version, status: prior.status }, data: {
      status: nextStatus, reviewerId: req.user.sub, version: { increment: 1 },
      ...(nextStatus === 'approved' ? { approvedAt: now } : {}),
      ...(nextStatus === 'correction_requested' ? { correctionRequestedAt: now, approvedAt: null } : {}),
      ...(nextStatus === 'rejected' ? { rejectedAt: now } : {}),
    } });
    if (changed.count !== 1) throw new AppError(409, 'This report changed in another request. Refresh the review queue.', 'SHIFT_REPORT_VERSION_CONFLICT');
    const updated = await tx.shiftReport.findUnique({ where: { id }, include: reportInclude });
    if (nextStatus === 'approved') await tx.shiftReportRevision.create({ data: { reportId: id, revision: prior.revision, authorId: req.user.sub, snapshotKind: 'approved', snapshot: safeJsonSnapshot(serializeReport(updated)) } });
    await tx.shiftReportEvent.create({ data: { reportId: id, actorId: req.user.sub, fromStatus: prior.status, toStatus: nextStatus, action: action === 'correction' && prior.status === 'approved' ? 'approved_report_amendment_requested' : action === 'correction' ? 'correction_requested' : action === 'reject' ? 'rejected' : action === 'approve' ? 'approved' : 'review_started', note, revision: prior.revision } });
    return tx.shiftReport.findUnique({ where: { id }, include: reportInclude });
  }, { isolationLevel: 'Serializable' });
  res.json(serializeReport(report));
}

shiftReportRouter.post('/shift-reports/:id/start-review', authenticate, allowRoles('admin','owner'), wrap(async (req, res) => reviewTransition(req, res, idParam.parse(req.params).id, 'review')));
shiftReportRouter.post('/shift-reports/:id/approve', authenticate, allowRoles('admin','owner'), wrap(async (req, res) => reviewTransition(req, res, idParam.parse(req.params).id, 'approve')));
shiftReportRouter.post('/shift-reports/:id/request-correction', authenticate, allowRoles('admin','owner'), wrap(async (req, res) => reviewTransition(req, res, idParam.parse(req.params).id, 'correction')));
shiftReportRouter.post('/shift-reports/:id/reject', authenticate, allowRoles('admin','owner'), wrap(async (req, res) => reviewTransition(req, res, idParam.parse(req.params).id, 'reject')));
