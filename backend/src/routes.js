import express, { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { prisma } from './db.js';
import { AppError, asyncHandler } from './errors.js';
import { authenticate, allowRoles, assertBranchRecordAccess, assertOperationalBranchAccess, getAuthorizedBranches, getOperationalBranchId } from './middleware/auth.js';
import { validate } from './middleware/validate.js';
import { login } from './services/auth.js';
import { isDevPasswordProvisioningEnabled, validateProvisioningEnvironment } from './services/provisioning.js';
import { createInventoryTransaction, createSale, postInventoryTransaction, receivePurchaseOrder } from './services/business.js';
import { getBranchInventorySnapshot, presentBranchInventory, reconcileOpeningStock } from './services/inventory.js';
import { createDailyChecks } from './services/daily-checks.js';
import { summarizeActiveBranchOperations, summarizeInventoryWarnings } from './services/dashboard.js';
import { getDashboardShiftReporting, shiftReportRouter } from './shift-report-routes.js';
import { forecastingRouter } from './forecasting-routes.js';
import { analyzeSpreadsheetImport, buildApprovedTemplates } from './services/spreadsheet-import-analysis.js';
import { buildShiftWorkbookPlan, inspectShiftWorkbook, normalizeProductName, shiftWorkbookLayoutHash } from './services/spreadsheet-import.js';
import { buildSpreadsheetInvestigation, buildSpreadsheetInvestigationReport } from './services/spreadsheet-investigation.js';
import { assertInvestigationJobReadAccess, assertInvestigationJobWriteAccess, getBranchInvestigationPage, getBranchInvestigationSummary, summarizeUnresolvedFindings } from './services/branch-investigations.js';
import { enqueueSpreadsheetImport } from './services/spreadsheet-import-queue.js';
import { createOrReuseImportJob, hasRetainedWorkbook, importSourceExpiresAt, retainedWorkbookBuffer, SOURCE_EXPIRED_MESSAGE } from './services/spreadsheet-import-retention.js';
import { assertSpreadsheetImportReviewable, classifyDraftImportRows, summarizeSpreadsheetImportReview } from './services/spreadsheet-import-review.js';
import { mapSpreadsheetImportProducts } from './services/spreadsheet-import-product-mapping.js';
import { getBranchPendingImports } from './services/pending-import-dashboard.js';
import { manilaBusinessDate, validateBusinessDate } from './services/shift-reports.js';

export const router = Router();
const wrap = asyncHandler;
async function findImportJob(db, id, { includeSource = false } = {}) {
  const rows = includeSource
    ? await db.$queryRaw`SELECT id, branch_id AS "branchId", created_by_id AS "createdById", source_file_name AS "sourceFileName", source_hash AS "sourceHash", source_data AS "sourceData", source_expires_at AS "sourceExpiresAt", source_purged_at AS "sourcePurgedAt", status, stage, progress, source_row_count AS "sourceRowCount", payload, distribution, ai_metadata AS "aiMetadata", errors, confirmed_at AS "confirmedAt", created_at AS "createdAt" FROM spreadsheet_import_jobs WHERE id = ${id}`
    : await db.$queryRaw`SELECT id, branch_id AS "branchId", created_by_id AS "createdById", source_file_name AS "sourceFileName", source_hash AS "sourceHash", source_data IS NOT NULL AS "sourceDataAvailable", source_expires_at AS "sourceExpiresAt", source_purged_at AS "sourcePurgedAt", status, stage, progress, source_row_count AS "sourceRowCount", payload, distribution, ai_metadata AS "aiMetadata", errors, confirmed_at AS "confirmedAt", created_at AS "createdAt" FROM spreadsheet_import_jobs WHERE id = ${id}`;
  return rows[0] || null;
}
async function updateImportJob(db, id, { payload, status, stage, progress, confirmedAt } = {}) {
  await db.$executeRaw`UPDATE spreadsheet_import_jobs SET payload = COALESCE(${payload === undefined ? null : JSON.stringify(payload)}::jsonb, payload), status = COALESCE(${status ?? null}, status), stage = COALESCE(${stage ?? null}, stage), progress = COALESCE(${progress ?? null}, progress), confirmed_at = COALESCE(${confirmedAt ?? null}, confirmed_at), updated_at = NOW() WHERE id = ${id}`;
}
async function ensureSpreadsheetInvestigation(db, job) {
  if (!job || !['review_ready','confirmed'].includes(job.status) || job.payload?.investigation || !Array.isArray(job.payload?.rows) || !job.payload.rows.length) return job;
  const branch=await db.branch.findUnique({where:{id:job.branchId},select:{name:true}});
  if(!branch) return job;
  const rebuilt=buildSpreadsheetInvestigation({jobId:job.id,plan:job.payload});
  const payload={...job.payload,rows:rebuilt.rows,investigation:rebuilt.investigation};
  await db.$executeRaw`UPDATE spreadsheet_import_jobs SET payload=${JSON.stringify(payload)}::jsonb,updated_at=NOW() WHERE id=${job.id} AND status IN ('review_ready','confirmed') AND payload->'investigation' IS NULL`;
  const fresh=await findImportJob(db,job.id);
  return fresh?.payload?.investigation?fresh:{...job,payload};
}
async function addDraftAvailabilityCounts(db, branchId, payload = {}, status = 'review_ready') {
  if(status==='confirmed'&&payload.importResults?.reviewSummary){
    const saved=payload.importResults.reviewSummary;
    return {draftEligibleRowCount:saved.draftEligibleRowCount??saved.reportLinkedRowCount??0,pendingReviewRowCount:saved.pendingReviewRowCount??0,expectedDraftReports:saved.expectedDraftReports??saved.importedShiftCount??0,unverifiedProposedProductCount:saved.unverifiedProposedProductCount??0,shiftReportConflictCount:0};
  }
  const rows=Array.isArray(payload.rows)?payload.rows:[];
  const classified=classifyDraftImportRows(rows);
  const outcomes=new Map(classified.outcomes.map(item=>[item.sourceRowId,item]));
  const groups=new Map();
  for(const row of rows){
    if(outcomes.get(row.sourceRowId||`${row.sourceSheet}:${row.sourceRow}`)?.disposition!=='draft_linked') continue;
    const key=`${row.businessDate}:${row.shiftType}`;
    groups.set(key,[...(groups.get(key)||[]),row]);
  }
  let conflicts=new Set();
  if(groups.size){
    const terms=[...groups.keys()].map(key=>{const [businessDate,shiftType]=key.split(':');return {branchId,businessDate:validateBusinessDate(businessDate),shiftType};});
    try{
      const existing=await db.shiftReport.findMany({where:{OR:terms},select:{businessDate:true,shiftType:true}});
      conflicts=new Set(existing.map(report=>`${report.businessDate.toISOString().slice(0,10)}:${report.shiftType}`));
    }catch{ /* Preview counts fall back to structural eligibility if a read replica is temporarily unavailable. */ }
  }
  const eligibleRows=[...groups.entries()].filter(([key])=>!conflicts.has(key)).flatMap(([,group])=>group).length;
  return {draftEligibleRowCount:eligibleRows,pendingReviewRowCount:rows.length-eligibleRows,expectedDraftReports:[...groups.keys()].filter(key=>!conflicts.has(key)).length,unverifiedProposedProductCount:classified.unverifiedProposedProductCount,shiftReportConflictCount:conflicts.size};
}
async function reconcileConfirmedImportDrafts(tx, { job, originalRows, payloadToSave, actorId, allowedProductIds = null, preserveNonDraftReports = false }) {
  const rows = payloadToSave.rows || [];
  const classification = classifyDraftImportRows(rows.filter(row => row.excluded !== true));
  const outcomeById = new Map(classification.outcomes.map(outcome => [outcome.sourceRowId, outcome]));
  for (const row of rows.filter(source => source.excluded === true)) {
    outcomeById.set(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`, {
      sourceRowId: row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`,
      disposition: 'pending_review',
      reasons: ['This source row was explicitly excluded from the strict import.'],
    });
  }
  if (allowedProductIds) for (const row of rows.filter(source => source.excluded !== true)) {
    const rowId = row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`;
    if (row.productMatch === 'existing' && allowedProductIds.has(row.productId)) continue;
    const outcome = outcomeById.get(rowId) || { sourceRowId: rowId, disposition: 'pending_review', reasons: [] };
    outcome.disposition = 'pending_review';
    outcome.reasons = [...new Set([...(outcome.reasons || []), 'Product mapping is not verified against an active product in this bakery.'])];
    outcomeById.set(rowId, outcome);
  }
  const reports = await tx.shiftReport.findMany({
    where: { branchId: job.branchId, importJobId: job.id },
    select: { id: true, businessDate: true, shiftType: true, status: true },
  });
  const reportByKey = new Map(reports.map(report => [`${report.businessDate.toISOString().slice(0, 10)}:${report.shiftType}`, report]));
  const reportById = new Map(reports.map(report => [report.id, report]));
  const eligibleRows = rows.filter(row => row.excluded !== true
    && outcomeById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`)?.disposition === 'draft_linked');
  const groups = new Map();
  for (const row of eligibleRows) {
    const key = `${row.businessDate}:${row.shiftType}`;
    groups.set(key, [...(groups.get(key) || []), row]);
  }

  let conflictCount = 0;
  let newDraftReportCount = 0;
  for (const [key, group] of groups) {
    const [businessDate, shiftType] = key.split(':');
    let report = reportByKey.get(key);
    if (!report) {
      const existing = await tx.shiftReport.findUnique({
        where: { branchId_businessDate_shiftType: { branchId: job.branchId, businessDate: validateBusinessDate(businessDate), shiftType } },
        select: { id: true, importJobId: true, status: true },
      });
      if (existing) {
        conflictCount += 1;
        for (const row of group) {
          const outcome = outcomeById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`);
          outcome.disposition = 'pending_review';
          outcome.reasons.push('A shift report already exists for this bakery, date, and shift.');
        }
        continue;
      }
      const requestHash = createHash('sha256').update(JSON.stringify({ jobId: job.id, branchId: job.branchId, date: businessDate, shift: shiftType })).digest('hex');
      report = await tx.shiftReport.create({ data: {
        branchId: job.branchId,
        businessDate: validateBusinessDate(businessDate),
        shiftType,
        reporterId: actorId,
        importJobId: job.id,
        idempotencyKey: `spreadsheet:${job.id}:${businessDate}:${shiftType}`,
        requestHash,
        notes: `Imported from ${job.sourceFileName}. Draft — Needs Review. Source rows remain linked to this import job.`,
      } });
      await tx.shiftReportEvent.create({ data: {
        reportId: report.id,
        actorId,
        toStatus: 'draft',
        action: 'spreadsheet_import_draft_completed_after_review',
        note: `Import ${job.id}`,
      } });
      reportByKey.set(key, report);
      newDraftReportCount += 1;
    }
    if (report.status !== 'draft') {
      conflictCount += 1;
      for (const row of group) {
        const rowId = row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`;
        const outcome = outcomeById.get(rowId);
        const prior = originalRows.find(source => (source.sourceRowId || `${source.sourceSheet}:${source.sourceRow}`) === rowId);
        if (preserveNonDraftReports && prior?.importOutcome?.disposition === 'draft_linked' && prior.importOutcome.reportId === report.id) {
          outcome.disposition = 'draft_linked';
          outcome.reportId = report.id;
        } else {
          outcome.disposition = 'pending_review';
          outcome.reasons.push('The linked shift report is no longer an editable draft.');
        }
      }
      continue;
    }
    for (const row of group) {
      const line = {
        productNameSnapshot: row.productName,
        kg: row.kg,
        beginningQty: row.beginningQty,
        producedQty: row.producedQty,
        pullOutQty: row.pullOutQty,
        deliveryOutQty: row.deliveryReturnDisposition === 'delivery_out' ? row.deliveryReturnQty : 0,
        returnsInQty: row.deliveryReturnDisposition === 'returns_in' ? row.deliveryReturnQty : 0,
        endingBalance: row.endingQty,
        inventoryCounted: true,
        openingStockSource: 'manual',
        openingStockExplanation: `Historical source ${job.sourceFileName}; worksheet ${row.sourceSheet}, row ${row.sourceRow}.`,
        discrepancyExplanation: null,
        sourceRemarks: row.remarks?.trim() || null,
        quantitySold: row.quantitySold,
        unitPrice: row.unitPrice.toFixed(2),
        lineTotal: row.totalAmount.toFixed(2),
      };
      await tx.shiftReportProductSale.upsert({
        where: { reportId_productId: { reportId: report.id, productId: row.productId } },
        create: { ...line, reportId: report.id, productId: row.productId },
        update: line,
      });
      const outcome = outcomeById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`);
      outcome.reportId = report.id;
    }
  }

  for (const prior of originalRows || []) {
    const oldOutcome = prior.importOutcome;
    if (!oldOutcome?.reportId || !prior.productId) continue;
    const priorReport = reportById.get(oldOutcome.reportId);
    if (preserveNonDraftReports && priorReport?.status !== 'draft') continue;
    const current = rows.find(row => row.sourceRowId === prior.sourceRowId);
    const currentOutcome = current && outcomeById.get(current.sourceRowId || `${current.sourceSheet}:${current.sourceRow}`);
    if (!currentOutcome || currentOutcome.disposition !== 'draft_linked' || current.productId !== prior.productId || currentOutcome.reportId !== oldOutcome.reportId) {
      await tx.shiftReportProductSale.deleteMany({ where: { reportId: oldOutcome.reportId, productId: prior.productId } });
    }
  }

  for (const row of rows) {
    const outcome = outcomeById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`);
    row.importOutcome = outcome || { sourceRowId: row.sourceRowId, disposition: 'pending_review', reasons: ['Source record retained for manual review.'] };
  }
  const linkedRowCount = rows.filter(row => row.importOutcome?.disposition === 'draft_linked').length;
  const allReports = [...reportByKey.values()];
  payloadToSave.reviewSummary = {
    ...summarizeSpreadsheetImportReview(payloadToSave),
    draftEligibleRowCount: linkedRowCount,
    pendingReviewRowCount: rows.length - linkedRowCount,
    expectedDraftReports: allReports.length,
    reportLinkedRowCount: linkedRowCount,
    shiftReportConflictCount: conflictCount,
  };
  payloadToSave.importResults = {
    ...(payloadToSave.importResults || {}),
    reportsCreated: allReports.map(report => ({
      reportId: report.id,
      businessDate: report.businessDate.toISOString?.().slice(0, 10) || String(report.businessDate).slice(0, 10),
      shiftType: report.shiftType,
      status: report.status,
      reviewRequired: report.status === 'draft',
    })),
    reviewSummary: payloadToSave.reviewSummary,
    pendingReviewRowCount: payloadToSave.reviewSummary.pendingReviewRowCount,
    draftEligibleRowCount: linkedRowCount,
    expectedDraftReports: allReports.length,
  };
  return { newDraftReportCount, linkedRowCount, conflictCount, reportCount: allReports.length };
}
const idParam = z.object({ id: z.string().min(1) });
const positive = z.number().positive();
const branchCreateInput = z.strictObject({
  name: z.string().trim().min(1).max(160),
  code: z.string().trim().min(1),
  address: z.string().trim().nullable().optional(),
  contactNumber: z.string().trim().nullable().optional(),
  managerName: z.string().trim().nullable().optional(),
  isCommissary: z.boolean().optional(),
  status: z.enum(['active','inactive','pending']).optional(),
});
const branchUpdateInput = branchCreateInput.partial().strict().refine(value => Object.keys(value).length > 0, 'Provide at least one branch field to update.');

async function assertBranchNameAvailable(tx, name, excludeId) {
  const duplicate = await tx.branch.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (duplicate) throw new AppError(409, 'A branch with this name already exists.', 'BRANCH_NAME_TAKEN');
}

async function serializableBranchChange(work) {
  try {
    return await prisma.$transaction(work, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error?.code === 'P2034') throw new AppError(409, 'Another branch change happened at the same time. Refresh and try again.', 'BRANCH_UPDATE_CONFLICT');
    throw error;
  }
}

validateProvisioningEnvironment();
const devPasswordProvisioningEnabled = () => isDevPasswordProvisioningEnabled();

router.post('/auth/login', validate(z.object({ username: z.string().min(1), password: z.string().min(1) })), wrap(async (req,res) => res.json(await login(req.body.username, req.body.password))));
router.post('/auth/logout', (_req,res) => res.json({ success: true }));
router.get('/auth/me', authenticate, wrap(async (req,res) => {
  const user = await prisma.staffUser.findUnique({ where: { id: req.user.sub }, include: { branch: true }, omit: { passwordHash: true } });
  if (!user || user.status !== 'active') throw new AppError(401, 'Authentication required', 'UNAUTHENTICATED');
  const { passwordHash, ...safeUser } = user;
  const operationalBranchId = getOperationalBranchId(req.user);
  const operationalBranch = operationalBranchId
    ? await prisma.branch.findUnique({ where: { id: operationalBranchId }, select: { id: true, name: true, status: true } })
    : null;
  res.json({ user: {
    ...safeUser,
    operationalBranchId: operationalBranch?.status === 'active' ? operationalBranch.id : null,
    operationalBranchName: operationalBranch?.status === 'active' ? operationalBranch.name : null,
    // Keep the selected/viewed branch separate for operational navigation.
    branchId: req.user.branchId,
    ...(req.user.role === 'admin' ? { branch: null } : {}),
  } });
}));
router.get('/auth/provisioning-mode', authenticate, allowRoles('admin','owner'), (_req,res) => {
  res.json({ enabled: devPasswordProvisioningEnabled() });
});

const activationInput = z.object({ token: z.string().min(32), password: z.string().min(12).max(200) });
router.post('/auth/activate', validate(activationInput), wrap(async (req,res) => {
  const tokenHash = createHash('sha256').update(req.body.token).digest('hex');
  const activated = await prisma.$transaction(async tx => {
    const invitation = await tx.accountActivationToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!invitation || invitation.consumedAt || invitation.expiresAt <= new Date()) throw new AppError(400, 'Activation link is invalid or expired', 'ACTIVATION_INVALID');
    if ((invitation.purpose === 'activation' && invitation.user.status !== 'pending') || (invitation.purpose === 'password_reset' && invitation.user.status !== 'active')) throw new AppError(400, 'Activation link is invalid or expired', 'ACTIVATION_INVALID');
    await tx.accountActivationToken.update({ where: { id: invitation.id }, data: { consumedAt: new Date() } });
    const user = await tx.staffUser.update({ where: { id: invitation.userId }, data: { passwordHash: await bcrypt.hash(req.body.password, 12), ...(invitation.purpose === 'activation' ? { status: 'active' } : {}) } });
    await tx.accountAuditEvent.create({ data: { targetUserId: user.id, branchId: user.branchId, action: invitation.purpose === 'activation' ? 'account.activated' : 'account.password_reset' } });
    return { user, purpose: invitation.purpose };
  }, { isolationLevel: 'Serializable' });
  res.json({ success: true, username: activated.user.username, action: activated.purpose });
}));

// Resource surface mirrors the entity operations used by the existing modules.
const resources = {
  branches: { model: 'branch', roles: ['admin','manager','owner'], writeRoles: ['admin'] },
  products: { model: 'product', roles: ['admin','manager','owner','cashier','production_staff'], writeRoles: ['admin','manager','owner'] },
  ingredients: { model: 'ingredient', roles: ['admin','manager','owner','production_staff'], writeRoles: ['admin','manager','owner'] },
  suppliers: { model: 'supplier', roles: ['admin','manager','owner'], writeRoles: ['admin'] },
  recipes: { model: 'recipe', roles: ['admin','manager','owner','production_staff'], writeRoles: ['admin'] },
  staff: { model: 'staffUser', roles: ['admin','owner'], password: true, readOnly: true },
  'purchase-orders': { model: 'purchaseOrder', roles: ['admin','manager','owner'], writeRoles: ['admin','manager','owner'] },
  sales: { model: 'saleTransaction', roles: ['admin','manager','owner','cashier'], readOnly: true },
  'inventory-transactions': { model: 'inventoryTransaction', roles: ['admin','manager','owner'], readOnly: true },
  'inventory-checks': { model: 'inventoryCheck', roles: ['admin','manager','owner'] },
  'inventory-breakdowns': { model: 'inventoryBreakdown', roles: ['admin','manager','owner'] },
  forecasts: { model: 'forecast', roles: ['admin','manager','owner'], writeRoles: ['admin','manager'] },
};
function cleanPayload(data, resource) {
  const out = { ...data };
  if (resource.model === 'inventoryCheck' && out.itemName) out.itemNameSnapshot = out.itemName;
  delete out.id; delete out.createdAt; delete out.updatedAt;
  if (resource.model === 'branch') { delete out.ownerId; delete out.createdById; }
  for (const key of ['branchName','productName','supplierName','cashierName','itemName','createdDate','updatedDate']) delete out[key];
  if (resource.password) {
    const hashed = out.password ? bcrypt.hashSync(out.password, 12) : undefined;
    delete out.password;
    delete out.passwordHash;
    if (hashed) out.passwordHash = hashed;
  }
  return out;
}
function normalizeProductCreateData(data) {
  const normalizeOptionalNumber = (key, label, integer = false) => {
    if (!Object.hasOwn(data, key)) return;
    const value = data[key];
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
      data[key] = value === undefined ? undefined : null;
      return;
    }
    const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isFinite(number) || (integer && !Number.isInteger(number))) {
      throw new AppError(400, `${label} must be ${integer ? 'a whole number' : 'a finite number'} or blank.`, 'PRODUCT_VALIDATION_ERROR');
    }
    data[key] = number;
  };

  normalizeOptionalNumber('shelfLifeDays', 'Shelf life', true);
  normalizeOptionalNumber('reorderPoint', 'Reorder point');
  normalizeOptionalNumber('safetyStock', 'Safety stock');
  return data;
}
async function createResourceRecord(tx, modelName, data, actorId) {
  if (modelName !== 'ingredient') return tx[modelName].create({ data });
  const ingredientData = { ...data };
  if (typeof ingredientData.sku === 'string') ingredientData.sku = ingredientData.sku.trim() || null;
  const openingQuantity = Number(ingredientData.currentStock ?? 0);
  if (!Number.isFinite(openingQuantity) || openingQuantity < 0) throw new AppError(400, 'Initial stock must be a nonnegative number');
  const branchId = ingredientData.branchId;
  if (openingQuantity > 0 && !branchId) throw new AppError(400, 'Initial ingredient stock requires an explicit branch assignment', 'BRANCH_REQUIRED');
  const ingredient = await tx.ingredient.create({ data: { ...ingredientData, currentStock: 0 } });
  if (openingQuantity > 0) {
    const now = new Date();
    await postInventoryTransaction(tx, { itemType: 'ingredient', itemId: ingredient.id, transactionType: 'opening', quantity: openingQuantity, branchId, unit: ingredient.unit, referenceId: ingredient.id, referenceType: 'ingredient_opening', createdById: actorId });
    await tx.branchInventoryBalance.update({ where: { branchId_ingredientId: { branchId, ingredientId: ingredient.id } }, data: { isReconciled: true, reconciledAt: now, reconciledById: actorId, reorderPoint: ingredientData.reorderPoint ?? 0, safetyStock: ingredientData.safetyStock ?? null } });
  }
  return ingredient;
}
const includesFor = model => ({
  staffUser: { branch: true },
  recipe: { ingredients: { include: { ingredient: true } }, product: true },
  purchaseOrder: { supplier: true, branch: true, items: true },
  saleTransaction: { items: true }, inventoryTransaction: { branch: true, createdBy: { select: { id: true, fullName: true } } },
  inventoryBreakdown: { product: true, branch: true }, inventoryCheck: { branch: true },
}[model]);
const branchOwnedModels = new Set(['purchaseOrder','inventoryTransaction','inventoryCheck','inventoryBreakdown','forecast','saleTransaction']);
const branchScopedModels = new Set([...branchOwnedModels, 'product','ingredient']);
const branchRoles = new Set(['owner','manager','cashier','production_staff']);
const canManageBranch = user => user.role === 'admin' || (user.branchId && ['owner','manager'].includes(user.role));
function applyBranchContext(user, data, modelName) {
  if (!branchScopedModels.has(modelName)) return;
  const branchId = user.operationalBranchId;
  if (!branchId) throw new AppError(403, 'This account has no valid operational bakery assignment.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (!(user.authorizedBranchIds || []).includes(branchId)) throw new AppError(403, 'Branch access denied.', 'BRANCH_FORBIDDEN');
  if (data.branchId && data.branchId !== branchId) throw new AppError(403, 'Request branch does not match the account operational bakery.', 'BRANCH_FORBIDDEN');
  data.branchId = branchId;
}
function scopeCatalogWhere(where, user, modelName) {
  const catalogBranchId = user.operationalBranchId;
  const allowedItemBranches = catalogBranchId ? [{ branchId: null }, { branchId: catalogBranchId }] : [{ branchId: null }];
  if (user.role === 'admin') {
    if (['product','ingredient'].includes(modelName)) return { AND: [where, { OR: allowedItemBranches }] };
    if (modelName === 'recipe') return { AND: [where, { product: { OR: allowedItemBranches } }] };
    return where;
  }
  if (['product','ingredient'].includes(modelName)) return { AND: [where, { OR: allowedItemBranches }] };
  if (modelName === 'recipe') return { AND: [where, { product: { OR: allowedItemBranches } }] };
  return where;
}
async function assertRelatedBranchItems(tx, modelName, data, branchId) {
  if (!branchId) return;
  const checkItem = async (model, id) => {
    if (!id) return;
    const item = await tx[model].findUnique({ where: { id }, select: { id: true, branchId: true, unit: true, name: true } });
    if (!item || (item.branchId && item.branchId !== branchId)) throw new AppError(403, 'Related record belongs to another branch or does not exist', 'BRANCH_FORBIDDEN');
    return item;
  };
  if (modelName === 'product' || modelName === 'ingredient') return;
  if (modelName === 'purchaseOrder') for (const line of data.items || []) {
    if (!line.ingredientId) throw new AppError(400, 'Purchase lines must reference an ingredient.');
    const ingredient = await checkItem('ingredient', line.ingredientId);
    if (line.unit !== ingredient.unit) throw new AppError(400, `Purchase unit for ${ingredient.name} must match its stock unit (${ingredient.unit}); unit conversion is not configured.`, 'INVENTORY_UNIT_MISMATCH');
  }
  if (modelName === 'recipe') {
    await checkItem('product', data.productId);
    for (const line of data.ingredients || []) await checkItem('ingredient', line.ingredientId);
  }
  if (modelName === 'inventoryCheck' && data.itemType === 'ingredient') await checkItem('ingredient', data.itemId);
  if (modelName === 'inventoryCheck' && data.itemType === 'product') await checkItem('product', data.itemId);
  if (modelName === 'inventoryBreakdown') await checkItem('product', data.productId);
}
async function assertCurrentBranchOwner(user, branchId, tx = prisma) {
  if (user.role === 'admin') return;
  if (user.role === 'owner') {
    if (!user.operationalBranchId || branchId !== user.operationalBranchId) throw new AppError(403, 'Branch access denied', 'BRANCH_FORBIDDEN');
    const membership = await tx.branch.findFirst({ where: { id: branchId, OR: [{ ownerId: user.sub }, ...(user.assignedBranchId ? [{ ownerId: null, id: user.assignedBranchId }] : [])] }, select: { id: true } });
    if (!membership) throw new AppError(403, 'Branch access denied', 'BRANCH_FORBIDDEN');
    return;
  }
  assertBranchRecordAccess(user, branchId);
}
async function issueActivation(tx, userId, purpose = 'activation') {
  const token = randomBytes(32).toString('base64url');
  await tx.accountActivationToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
  await tx.accountActivationToken.create({ data: { userId, tokenHash: createHash('sha256').update(token).digest('hex'), purpose, expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000) } });
  return token;
}
function activationUrl(token) { return `${(process.env.FRONTEND_ORIGIN || 'http://localhost:5173').split(',')[0].trim()}/activate?token=${encodeURIComponent(token)}`; }
function safeAccount(user) { const { passwordHash, ...safe } = user; return safe; }

router.post('/spreadsheet-import/preview', authenticate, allowRoles('admin','owner'), express.raw({
  type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','text/csv','application/octet-stream'], limit: '50mb',
}), wrap(async (req,res) => {
  const branchId = assertOperationalBranchAccess(req.user, req.user.operationalBranchId);
  const requestedBranchId = req.get('x-branch-context');
  if (requestedBranchId) assertOperationalBranchAccess(req.user, requestedBranchId);
  const branch = await prisma.branch.findUnique({ where: { id: branchId, status: 'active' }, select: { id: true, name: true, code: true } });
  if (!branch) throw new AppError(404, 'The selected active bakery was not found.', 'IMPORT_BRANCH_NOT_FOUND');
  let fileName = req.get('x-file-name') || 'shift-report.xlsx';
  try { fileName = decodeURIComponent(fileName); } catch { throw new AppError(400, 'The workbook filename is invalid.', 'SPREADSHEET_INVALID'); }
  if (req.get('x-import-async') === 'true') {
    if (!Buffer.isBuffer(req.body) || !req.body.length || req.body.length > 50 * 1024 * 1024) throw new AppError(400, 'The workbook must be non-empty and 50 MB or smaller.', 'SPREADSHEET_INVALID');
    const sourceHash = createHash('sha256').update(req.body).digest('hex');
    const { job } = await createOrReuseImportJob(prisma, {
      id: randomBytes(16).toString('hex'), branchId, createdById: req.user.sub, fileName, sourceHash,
      sourceData: req.body, sourceExpiresAt: importSourceExpiresAt(),
      aiMetadata: { status: 'pending', allowExternalAnalysis: req.get('x-groq-analysis-consent') === 'true' },
      forceNew: true,
    });
    if (job.status === 'queued') enqueueSpreadsheetImport(job.id);
    if (job.status === 'failed') { const stored = await findImportJob(prisma, job.id); throw new AppError(422, stored.errors?.message || 'Import processing failed. Retry the job.', stored.errors?.code || 'IMPORT_PROCESSING_FAILED'); }
    if (job.status === 'review_ready' || job.status === 'confirmed') {
      const stored = await ensureSpreadsheetInvestigation(prisma,await findImportJob(prisma, job.id)); const saved = stored.payload || {};
      return res.json({ ...saved, rows: (saved.rows || []).slice(0,250), rowCount: stored.sourceRowCount, reviewSummary: { ...summarizeSpreadsheetImportReview(saved), ...await addDraftAvailabilityCounts(prisma,stored.branchId,saved,job.status) }, ai: stored.aiMetadata, importJob: { id: stored.id, status: stored.status, stage: stored.stage, progress: stored.progress }, imported: saved.importResults || null, previewOnly: true });
    }
    return res.status(202).json({ importJob: job, previewOnly: true });
  }
  const products = await prisma.product.findMany({
    where: { status: 'active', OR: [{ branchId }, { branchId: null }] },
    select: { id: true, name: true, branchId: true, sellingPrice: true, unit: true },
  });
  const allowExternalAnalysis = req.get('x-groq-analysis-consent') === 'true';
  const { parsed, plan, ai } = await analyzeSpreadsheetImport({ buffer: req.body, fileName, branch, products, allowExternalAnalysis });
  const { job, reused } = await createOrReuseImportJob(prisma, {
    id: randomBytes(16).toString('hex'), branchId, createdById: req.user.sub, fileName, sourceHash: parsed.contentHash,
    sourceData: req.body, sourceExpiresAt: importSourceExpiresAt(), aiMetadata: ai,
    forceNew: true,
  });
  if (reused) {
    if (job.status === 'queued') enqueueSpreadsheetImport(job.id);
    if (job.status === 'review_ready' || job.status === 'confirmed') {
      const stored = await ensureSpreadsheetInvestigation(prisma,await findImportJob(prisma, job.id)); const saved = stored.payload || {};
      return res.json({ ...saved, rows: (saved.rows || []).slice(0,250), rowCount: stored.sourceRowCount, reviewSummary: { ...summarizeSpreadsheetImportReview(saved), ...await addDraftAvailabilityCounts(prisma,stored.branchId,saved,job.status) }, ai: stored.aiMetadata, importJob: { id: stored.id, status: stored.status, stage: stored.stage, progress: stored.progress }, imported: saved.importResults || null, previewOnly: true });
    }
    return res.status(202).json({ importJob: job, previewOnly: true });
  }
  const reviewedPlan = await buildSpreadsheetInvestigationReport({ jobId: job.id, branchName: branch.name, plan, allowExternalAnalysis });
  reviewedPlan.reviewSummary={...summarizeSpreadsheetImportReview(reviewedPlan),...await addDraftAvailabilityCounts(prisma,branchId,reviewedPlan)};
  ai.investigation = reviewedPlan.investigation.ai;
  await prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status='review_ready',stage='review_ready',progress=100,source_row_count=${parsed.rows.length},payload=${JSON.stringify(reviewedPlan)}::jsonb,distribution=${JSON.stringify(reviewedPlan.distribution)}::jsonb,ai_metadata=${JSON.stringify(ai)}::jsonb,updated_at=NOW() WHERE id=${job.id}`;
  res.json({ ...reviewedPlan, rows: reviewedPlan.rows.slice(0,250).map((row,importRowIndex)=>({...row,importRowIndex})), rowCount: reviewedPlan.rows.length, reviewSummary: summarizeSpreadsheetImportReview(reviewedPlan), importJob: { id: job.id, status: 'review_ready', stage: 'review_ready', progress: 100 }, ai, previewOnly: true });
}));

router.get('/spreadsheet-import/:id', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job) throw new AppError(404, 'Import job not found.', 'IMPORT_JOB_NOT_FOUND');
  const { readOnly } = assertInvestigationJobReadAccess(req.user, job);
  const reviewedJob=readOnly ? job : await ensureSpreadsheetInvestigation(prisma,job);
  const payload = reviewedJob.payload || {};
  const investigation = payload.investigation || null;
  const reviewSummary={...(payload.reviewSummary||summarizeSpreadsheetImportReview(payload)),...await addDraftAvailabilityCounts(prisma,job.branchId,payload,job.status)};
  res.json({ id: job.id, status: job.status, stage: job.stage, progress: job.progress, branchId: job.branchId, readOnly, sourceFileName: job.sourceFileName, sourceHash: job.sourceHash, sourceRowCount: job.sourceRowCount, sourceExpired: !hasRetainedWorkbook(reviewedJob), distribution: job.distribution, ai: job.aiMetadata, investigation: investigation ? { title: investigation.title, generatedAt: investigation.generatedAt, executiveSummary: investigation.executiveSummary, aiNarrative: investigation.aiNarrative || null, summary: investigation.summary, groups: investigation.groups, ai: investigation.ai, reviewStatuses: investigation.reviewStatuses, financialImpact: investigation.financialImpact } : null, reviewSummary, errors: job.errors, importResults: payload.importResults || null, warnings: payload.warnings || [], source: payload.source || null, createdAt: job.createdAt.toISOString() });
}));

router.get('/spreadsheet-import/:id/product-options', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job) throw new AppError(404, 'Import job not found.', 'IMPORT_JOB_NOT_FOUND');
  assertInvestigationJobReadAccess(req.user, job);
  const products = await prisma.product.findMany({
    where: { status: 'active', OR: [{ branchId: job.branchId }, { branchId: null }] },
    select: { id: true, name: true, branchId: true, unit: true, sku: true, barcode: true },
    orderBy: { name: 'asc' },
    take: 1000,
  });
  const sourceNames = new Map();
  for (const row of job.payload?.rows || []) {
    if (row.productMatch === 'existing' && row.productId) continue;
    const normalizedName = normalizeProductName(row.productName);
    if (!normalizedName) continue;
    const prior = sourceNames.get(normalizedName);
    sourceNames.set(normalizedName, { normalizedName, sourceName: prior?.sourceName || row.productName, rowCount: (prior?.rowCount || 0) + 1 });
  }
  res.json({ products, sourceProductNames: [...sourceNames.values()].sort((left, right) => left.sourceName.localeCompare(right.sourceName)) });
}));

router.post('/spreadsheet-import/:id/product-mappings', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const input = z.object({
    autoMatchUnambiguous: z.boolean().default(true),
    mappings: z.array(z.object({ sourceName: z.string().trim().min(1).max(200), productId: z.string().trim().min(1).max(128) }).strict()).max(200).default([]),
  }).strict().refine(value => value.autoMatchUnambiguous || value.mappings.length > 0, 'Choose automatic matching or at least one recurring source name to map.').parse(req.body);
  const job = await findImportJob(prisma, req.params.id);
  if (!job || !['review_ready','confirmed'].includes(job.status)) throw new AppError(404, 'Editable import job not found.', 'IMPORT_JOB_NOT_EDITABLE');
  assertOperationalBranchAccess(req.user, job.branchId);
  const originalPayloadSnapshot = JSON.stringify(job.payload);
  const originalRows = structuredClone(job.payload?.rows || []);
  if (!originalRows.length) throw new AppError(409, 'This import has no persisted source rows to map.', 'IMPORT_ROWS_UNAVAILABLE');
  const [branch, products] = await Promise.all([
    prisma.branch.findUnique({ where: { id: job.branchId }, select: { id: true, name: true } }),
    prisma.product.findMany({ where: { status: 'active', OR: [{ branchId: job.branchId }, { branchId: null }] }, select: { id: true, name: true, branchId: true, unit: true, sku: true, barcode: true }, orderBy: { name: 'asc' } }),
  ]);
  if (!branch) throw new AppError(409, 'The target bakery is no longer active.', 'IMPORT_BRANCH_INACTIVE');
  const actor = await prisma.staffUser.findUnique({ where: { id: req.user.sub }, select: { fullName: true } });
  const mappingResult = mapSpreadsheetImportProducts({
    rows: originalRows,
    products,
    branchId: job.branchId,
    mappings: input.mappings,
    autoMatchUnambiguous: input.autoMatchUnambiguous,
    reviewerId: req.user.sub,
    reviewerName: actor?.fullName || null,
  });
  if (!mappingResult.matchedRows) throw new AppError(409, 'No source rows had a safe match. Unmapped rows remain pending for review.', 'IMPORT_NO_PRODUCT_MATCHES');
  const plan = buildShiftWorkbookPlan({
    fileName: job.payload?.source?.fileName || job.sourceFileName,
    contentHash: job.payload?.source?.sha256 || job.sourceHash,
    sheetSummaries: job.payload?.sheets || [],
    rows: mappingResult.rows,
  }, { branchId: job.branchId, branchName: branch.name, products });
  const payloadToSave = { ...job.payload, ...plan, rows: plan.rows, investigation: job.payload?.investigation || null };
  payloadToSave.reviewSummary = summarizeSpreadsheetImportReview(payloadToSave);
  const sourceRowsBefore = originalRows.length;
  let reconciliation = { newDraftReportCount: 0, linkedRowCount: 0, conflictCount: 0, reportCount: 0 };
  try {
    await prisma.$transaction(async tx => {
      const [locked] = await tx.$queryRaw`SELECT status,payload FROM spreadsheet_import_jobs WHERE id=${job.id} FOR UPDATE`;
      if (locked?.status !== job.status || JSON.stringify(locked?.payload) !== originalPayloadSnapshot) {
        throw new AppError(409, 'Another reviewer changed this import. Refresh the source rows before mapping products.', 'IMPORT_ROW_VERSION_CONFLICT');
      }
      if (job.status === 'confirmed') reconciliation = await reconcileConfirmedImportDrafts(tx, { job, originalRows, payloadToSave, actorId: req.user.sub });
      const changed = await tx.$executeRaw`UPDATE spreadsheet_import_jobs SET payload=${JSON.stringify(payloadToSave)}::jsonb,distribution=${JSON.stringify(plan.distribution)}::jsonb,updated_at=NOW() WHERE id=${job.id} AND status=${job.status}`;
      if (changed === 0) throw new AppError(409, 'This import changed in another request. Refresh the source rows before mapping products.', 'IMPORT_ROW_VERSION_CONFLICT');
      await tx.accountAuditEvent.create({ data: {
        actorId: req.user.sub,
        branchId: job.branchId,
        action: 'spreadsheet_import.products_bulk_mapped',
        details: {
          jobId: job.id,
          sourceRowCount: sourceRowsBefore,
          autoMatchUnambiguous: input.autoMatchUnambiguous,
          mappings: mappingResult.mappings,
          matchedRows: mappingResult.matchedRows,
          identifierMappedRows: mappingResult.identifierMappedRows,
          nameMappedRows: mappingResult.nameMappedRows,
          manuallyMappedRows: mappingResult.manuallyMappedRows,
          unmatchedRows: mappingResult.unmatchedRows,
          ambiguousRows: mappingResult.ambiguousRows,
          draftLinkedRows: payloadToSave.reviewSummary.draftEligibleRowCount,
          pendingReviewRows: payloadToSave.reviewSummary.pendingReviewRowCount,
          draftReportsCreated: reconciliation.newDraftReportCount,
          unresolvedFindingCount: payloadToSave.reviewSummary.unresolvedFindingCount,
          reviewerName: actor?.fullName || null,
        },
      } });
    }, { isolationLevel: 'Serializable', timeout: 120_000 });
  } catch (error) {
    if (error?.code === 'P2034' || error?.code === '40001' || error?.meta?.code === '40001' || error?.cause?.code === '40001') {
      throw new AppError(409, 'Another reviewer changed this import. Refresh the source rows before mapping products.', 'IMPORT_ROW_VERSION_CONFLICT');
    }
    throw error;
  }
  res.json({
    jobId: job.id,
    status: job.status,
    matchedRows: mappingResult.matchedRows,
    automaticallyMappedRows: mappingResult.identifierMappedRows + mappingResult.nameMappedRows,
    identifierMappedRows: mappingResult.identifierMappedRows,
    nameMappedRows: mappingResult.nameMappedRows,
    manuallyMappedRows: mappingResult.manuallyMappedRows,
    unmatchedRows: mappingResult.unmatchedRows,
    ambiguousRows: mappingResult.ambiguousRows,
    draftEligibleRowCount: payloadToSave.reviewSummary.draftEligibleRowCount,
    pendingReviewRowCount: payloadToSave.reviewSummary.pendingReviewRowCount,
    expectedDraftReports: payloadToSave.reviewSummary.expectedDraftReports,
    draftReportsCreated: reconciliation.newDraftReportCount,
    unresolvedFindingCount: payloadToSave.reviewSummary.unresolvedFindingCount,
    mappings: mappingResult.mappings,
    reviewSummary: payloadToSave.reviewSummary,
  });
}));

router.get('/spreadsheet-import/:id/records', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job) throw new AppError(404, 'Import job not found.', 'IMPORT_JOB_NOT_FOUND');

  // URL job IDs are selectors, never branch authorization. A Super Admin viewing
  // another bakery must use the assigned operational branch to open its records.
  const operationalBranchId = getOperationalBranchId(req.user);
  if (!operationalBranchId || job.branchId !== operationalBranchId || !(req.user.authorizedBranchIds || []).includes(job.branchId)) {
    throw new AppError(403, 'Import records are available only for your assigned operational bakery.', 'BRANCH_FORBIDDEN');
  }
  if (job.status !== 'confirmed') throw new AppError(409, 'Imported records are available after the import is confirmed.', 'IMPORT_NOT_CONFIRMED');

  const reports = await prisma.shiftReport.findMany({
    where: { branchId: operationalBranchId, importJobId: job.id },
    select: {
      id: true, businessDate: true, shiftType: true, status: true, reporterId: true,
      importJob: { select: { sourceFileName: true } },
      _count: { select: { productSales: true } },
    },
    orderBy: [{ businessDate: 'asc' }, { shiftType: 'asc' }],
  });
  const reportIds = reports.map(report => report.id);
  const lines = reportIds.length ? await prisma.shiftReportProductSale.findMany({
    where: { reportId: { in: reportIds } }, select: { productId: true }, distinct: ['productId'],
  }) : [];
  const productIds = [...new Set(lines.map(line => line.productId).filter(Boolean))];
  const products = productIds.length ? await prisma.product.findMany({
    where: { id: { in: productIds }, OR: [{ branchId: operationalBranchId }, { branchId: null }] },
    select: { id: true, name: true, sku: true, category: true, productType: true, sellingPrice: true, unit: true, status: true, branchId: true },
    orderBy: { name: 'asc' },
  }) : [];

  res.json({
    jobId: job.id, status: job.status, branchId: operationalBranchId, sourceFileName: job.sourceFileName,
    sourceRowCount: job.sourceRowCount,
    reviewSummary: job.payload?.importResults?.reviewSummary || job.payload?.reviewSummary || null,
    pendingReviewRowCount: Array.isArray(job.payload?.rows) ? job.payload.rows.filter(row => row.importOutcome?.disposition === 'pending_review').length : 0,
    products,
    reports: reports.map(report => ({
      id: report.id, businessDate: report.businessDate, shiftType: report.shiftType, status: report.status,
      reporterId: report.reporterId, productLineCount: report._count.productSales,
      sourceFileName: report.importJob?.sourceFileName || job.sourceFileName,
    })),
  });
}));

router.get('/spreadsheet-import/:id/structure', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const job=await findImportJob(prisma,req.params.id,{includeSource:true});
  if(!job) throw new AppError(404,'Import job not found.','IMPORT_JOB_NOT_FOUND');
  const allowed=await getAuthorizedBranches(prisma,req.user);
  if(!allowed.some(branch=>branch.id===job.branchId)||(req.user.role!=='admin'&&req.user.operationalBranchId!==job.branchId)) throw new AppError(403,'Import job belongs to another bakery.','BRANCH_FORBIDDEN');
  const source=retainedWorkbookBuffer(job);
  if(!source) throw new AppError(410,SOURCE_EXPIRED_MESSAGE,'IMPORT_SOURCE_EXPIRED');
  const inspection=inspectShiftWorkbook(source,{fileName:job.sourceFileName});
  res.json({layoutHash:shiftWorkbookLayoutHash(source,{fileName:job.sourceFileName}),sheets:inspection});
}));

router.post('/spreadsheet-import/:id/manual-mapping', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const mappingSchema=z.object({sheets:z.record(z.string().min(1).max(120),z.object({skip:z.boolean().optional(),headerRow:z.number().int().min(1).max(100).optional(),fields:z.record(z.string().min(1).max(40),z.number().int().min(0).max(500)).optional(),businessDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),shiftType:z.enum(['morning','night']).nullable().optional()}).strict())}).strict().refine(value=>Object.keys(value.sheets).length<=250);
  const mapping=mappingSchema.parse(req.body);
  const job=await findImportJob(prisma,req.params.id);
  if(!job) throw new AppError(404,'Import job not found.','IMPORT_JOB_NOT_FOUND');
  assertOperationalBranchAccess(req.user,job.branchId);
  if(!['mapping_required','failed'].includes(job.status)) throw new AppError(409,'Manual mapping is only available for an import that needs field mapping.','IMPORT_MAPPING_NOT_REQUIRED');
  if(!hasRetainedWorkbook(job)) throw new AppError(410,SOURCE_EXPIRED_MESSAGE,'IMPORT_SOURCE_EXPIRED');
  await prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status='queued',stage='queued',progress=0,errors=NULL,cancelled_at=NULL,ai_metadata=${JSON.stringify({status:'manual_mapping_pending',manualMapping:mapping,requestedById:req.user.sub,allowExternalAnalysis:job.aiMetadata?.allowExternalAnalysis===true})}::jsonb,updated_at=NOW() WHERE id=${job.id}`;
  enqueueSpreadsheetImport(job.id);
  res.status(202).json({id:job.id,status:'queued',mappingSource:'manual'});
}));

router.post('/spreadsheet-import/:id/approve-mapping', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  z.object({approved:z.literal(true)}).strict().parse(req.body);
  const job=await findImportJob(prisma,req.params.id,{includeSource:true});
  if(!job||job.status!=='review_ready') throw new AppError(409,'Only a Review Ready import can have its mapping approved.','IMPORT_MAPPING_NOT_READY');
  assertOperationalBranchAccess(req.user,job.branchId);
  if(!['ai_analyzed','manual_mapping'].includes(job.aiMetadata?.status)) throw new AppError(409,'Only a live Groq or manually mapped layout can be approved for reuse.','IMPORT_MAPPING_UNAPPROVABLE');
  const source=retainedWorkbookBuffer(job);
  if(!source) throw new AppError(410,SOURCE_EXPIRED_MESSAGE,'IMPORT_SOURCE_EXPIRED');
  const inspection=inspectShiftWorkbook(source,{fileName:job.sourceFileName});
  const layoutHash=shiftWorkbookLayoutHash(source,{fileName:job.sourceFileName});
  const templates=buildApprovedTemplates(job.aiMetadata.sheets||[],inspection);
  if(!templates) throw new AppError(409,'This workbook mapping uses fixed sheet dates or shifts and is not safe to reuse.','IMPORT_MAPPING_NOT_REUSABLE');
  const retentionDays=Math.max(1,Math.min(3650,Number(process.env.IMPORT_MAPPING_RETENTION_DAYS||180)));
  const expiresAt=new Date(Date.now()+retentionDays*24*60*60*1000);
  const result=await prisma.$transaction(async tx=>{
    const latest=await tx.spreadsheetImportMapping.aggregate({where:{branchId:job.branchId,layoutHash},_max:{version:true}});
    const version=(latest._max.version||0)+1;
    const mapping=await tx.spreadsheetImportMapping.create({data:{branchId:job.branchId,layoutHash,version,templates,model:job.aiMetadata?.model||null,approvedById:req.user.sub,expiresAt}});
    await tx.accountAuditEvent.create({data:{actorId:req.user.sub,branchId:job.branchId,action:'spreadsheet_import.mapping_approved',details:{jobId:job.id,layoutHash,version,mappingSource:job.aiMetadata.status,expiresAt:expiresAt.toISOString()}}});
    return mapping;
  },{isolationLevel:'Serializable'});
  res.status(201).json({id:result.id,branchId:result.branchId,layoutHash:result.layoutHash,version:result.version,approvedAt:result.approvedAt,expiresAt:result.expiresAt});
}));

router.post('/spreadsheet-import/:id/reanalyze', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  z.object({reanalyze:z.literal(true),allowExternalAnalysis:z.literal(true)}).strict().parse(req.body);
  const job=await findImportJob(prisma,req.params.id);
  if(!job||job.status!=='review_ready') throw new AppError(409,'Only a Review Ready import can be re-analyzed.','IMPORT_NOT_REANALYZABLE');
  assertOperationalBranchAccess(req.user,job.branchId);
  if(!hasRetainedWorkbook(job)) throw new AppError(410,SOURCE_EXPIRED_MESSAGE,'IMPORT_SOURCE_EXPIRED');
  await prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status='queued',stage='queued',progress=0,errors=NULL,ai_metadata='{"status":"pending","forceGroq":true,"allowExternalAnalysis":true}'::jsonb,updated_at=NOW() WHERE id=${job.id}`;
  enqueueSpreadsheetImport(job.id);
  res.status(202).json({id:job.id,status:'queued',mappingSource:'live_groq_requested'});
}));

router.post('/spreadsheet-import/:id/cancel', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job) throw new AppError(404, 'Import job not found.', 'IMPORT_JOB_NOT_FOUND');
  assertOperationalBranchAccess(req.user,job.branchId);
  const changed = await prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status='cancelled',stage='cancelled',cancelled_at=NOW(),updated_at=NOW() WHERE id=${job.id} AND status IN ('queued','processing','failed')`;
  res.json({ id: job.id, cancelled: changed > 0 });
}));

router.post('/spreadsheet-import/:id/retry', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job || !['failed','cancelled'].includes(job.status) && !(job.status === 'review_ready' && job.aiMetadata?.status !== 'ai_analyzed')) throw new AppError(409, 'Only a failed, cancelled, or manually analyzed import can be retried.', 'IMPORT_NOT_RETRYABLE');
  assertOperationalBranchAccess(req.user,job.branchId);
  if (!hasRetainedWorkbook(job)) throw new AppError(410, SOURCE_EXPIRED_MESSAGE, 'IMPORT_SOURCE_EXPIRED');
  await prisma.$executeRaw`UPDATE spreadsheet_import_jobs SET status='queued',stage='queued',progress=0,errors=NULL,cancelled_at=NULL,updated_at=NOW() WHERE id=${job.id}`;
  enqueueSpreadsheetImport(job.id);
  res.status(202).json({ id: job.id, status: 'queued' });
}));

router.get('/spreadsheet-import/:id/rows', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job) throw new AppError(404, 'Import job not found.', 'IMPORT_JOB_NOT_FOUND');
  assertInvestigationJobReadAccess(req.user,job);
  const offset = Math.max(0, Math.min(job.sourceRowCount, Number(req.query.offset) || 0));
  const limit = Math.max(1, Math.min(250, Number(req.query.limit) || 100));
  const search = String(req.query.search || '').slice(0, 100).toLowerCase();
  const sort = ['sourceSheet','sourceRow','businessDate','shiftType','productName','quantitySold','totalAmount'].includes(String(req.query.sort)) ? String(req.query.sort) : null;
  const direction = req.query.direction === 'desc' ? -1 : 1;
  const all = Array.isArray(job.payload?.rows) ? job.payload.rows : [];
  const sourceRowId = String(req.query.sourceRowId || '').trim();
  if (sourceRowId) {
    const importRowIndex = all.findIndex(row => row.sourceRowId === sourceRowId);
    if (importRowIndex < 0) throw new AppError(404, 'Import source row not found.', 'IMPORT_ROW_NOT_FOUND');
    return res.json({ total: all.length, offset: importRowIndex, limit: 1, rows: [{ ...all[importRowIndex], importRowIndex }] });
  }
  const filtered = (search ? all.map((row,importRowIndex)=>({row,importRowIndex})).filter(({row})=>String(row.productName).toLowerCase().includes(search)||String(row.sourceSheet).toLowerCase().includes(search)) : all.map((row,importRowIndex)=>({row,importRowIndex})));
  if (sort) filtered.sort((x,y) => { const a=x.row,b=y.row,left=a[sort],right=b[sort]; return (typeof left==='number'&&typeof right==='number' ? left-right : String(left??'').localeCompare(String(right??''),'en',{numeric:true})) * direction; });
  res.json({ total: filtered.length, offset, limit, rows: filtered.slice(offset,offset+limit).map(item=>({...item.row,importRowIndex:item.importRowIndex})) });
}));

router.get('/spreadsheet-import/:id/findings', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job=await findImportJob(prisma,req.params.id);
  if(!job) throw new AppError(404,'Import job not found.','IMPORT_JOB_NOT_FOUND');
  const { readOnly }=assertInvestigationJobReadAccess(req.user,job);
  const reviewedJob=readOnly ? job : await ensureSpreadsheetInvestigation(prisma,job);
  const query=z.object({offset:z.coerce.number().int().min(0).max(100000).default(0),limit:z.coerce.number().int().min(1).max(100).default(50),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),shift:z.enum(['morning','night']).optional(),product:z.string().trim().max(100).optional(),severity:z.enum(['high','medium','low','info']).optional(),category:z.string().trim().max(80).optional(),status:z.enum(['Open','Under Review','Explained','Resolved','Unresolved']).optional(),includeInactive:z.enum(['true','false']).optional()}).parse(req.query);
  const report=reviewedJob.payload?.investigation||{findings:[],groups:[],summary:{findingCount:0,countsByCategory:{},countsBySeverity:{}}};
  const productNeedle=(query.product||'').toLocaleLowerCase();
  const filtered=(report.findings||[]).filter(item=>(query.includeInactive==='true'||item.active!==false)&&(!query.date||item.businessDate===query.date)&&(!query.shift||item.shiftType===query.shift)&&(!productNeedle||String(item.productName||'').toLocaleLowerCase().includes(productNeedle))&&(!query.severity||item.severity===query.severity)&&(!query.category||item.category===query.category)&&(!query.status||item.status===query.status));
  res.json({title:report.title,generatedAt:report.generatedAt,executiveSummary:report.executiveSummary,aiNarrative:report.aiNarrative||null,summary:report.summary,unresolvedSummary:summarizeUnresolvedFindings(report.findings||[]),groups:report.groups||[],ai:report.ai,financialImpact:report.financialImpact,readOnly,findings:filtered.slice(query.offset,query.offset+query.limit),total:filtered.length,offset:query.offset,limit:query.limit,hasMore:query.offset+query.limit<filtered.length});
}));

router.post('/spreadsheet-import/:id/findings/acknowledge-all', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job) throw new AppError(404, 'Import job not found.', 'IMPORT_JOB_NOT_FOUND');
  assertInvestigationJobWriteAccess(req.user, job);
  if (!['review_ready','confirmed'].includes(job.status)) throw new AppError(409, 'Findings can only be acknowledged for a review-ready or confirmed import.', 'IMPORT_NOT_REVIEWABLE');
  const result = await prisma.$transaction(async tx => {
    const [locked] = await tx.$queryRaw`SELECT payload FROM spreadsheet_import_jobs WHERE id=${job.id} FOR UPDATE`;
    const payload = locked?.payload;
    const findings = payload?.investigation?.findings;
    if (!Array.isArray(findings)) throw new AppError(409, 'This import has no persisted investigation findings.', 'IMPORT_FINDINGS_UNAVAILABLE');
    const actor = await tx.staffUser.findUnique({ where: { id: req.user.sub }, select: { fullName: true } });
    const actorName = actor?.fullName || null;
    const acknowledgedAt = new Date().toISOString();
    const newlyAcknowledged = [];
    for (const finding of findings) {
      const resolved = String(finding?.status || 'Open').toLowerCase() === 'resolved';
      const superseded = finding?.active === false && typeof finding.explanation === 'string' && /no longer reproduce|superseded/i.test(finding.explanation);
      if (!finding || resolved || superseded || finding.acknowledgment?.acknowledgedAt) continue;
      finding.acknowledgment = { acknowledgedAt, acknowledgedById: req.user.sub, acknowledgedByName: actorName };
      newlyAcknowledged.push(finding);
    }
    if (newlyAcknowledged.length) {
      payload.investigation.findings = findings;
      payload.reviewSummary=summarizeSpreadsheetImportReview(payload);
      await tx.$executeRaw`UPDATE spreadsheet_import_jobs SET payload=${JSON.stringify(payload)}::jsonb,updated_at=NOW() WHERE id=${job.id}`;
      await tx.accountAuditEvent.createMany({ data: newlyAcknowledged.map(finding => ({
        actorId: req.user.sub,
        branchId: job.branchId,
        action: 'spreadsheet_import.investigation.acknowledged',
        details: { jobId: job.id, findingId: finding.id, sourceRowId: finding.sourceRowId || null, actorName, acknowledgedAt },
      })) });
    }
    return { newlyAcknowledged: newlyAcknowledged.length, summary: summarizeUnresolvedFindings(findings) };
  }, { isolationLevel: 'Serializable' });
  res.json({ ...result, jobId: job.id });
}));

router.get('/spreadsheet-import/:id/findings/:findingId', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job=await findImportJob(prisma,req.params.id);
  if(!job) throw new AppError(404,'Import job not found.','IMPORT_JOB_NOT_FOUND');
  const { readOnly }=assertInvestigationJobReadAccess(req.user,job);
  const reviewedJob=readOnly ? job : await ensureSpreadsheetInvestigation(prisma,job);
  const finding=(reviewedJob.payload?.investigation?.findings||[]).find(item=>item.id===req.params.findingId);
  if(!finding) throw new AppError(404,'Investigation finding is no longer available for this import.','IMPORT_FINDING_NOT_FOUND');
  const events=await prisma.$queryRaw`SELECT id,actor_id AS "actorId",details->>'actorName' AS "actorName",action,details,created_at AS "createdAt" FROM account_audit_events WHERE branch_id=${job.branchId} AND action LIKE 'spreadsheet_import.investigation.%' AND details->>'jobId'=${job.id} AND details->>'findingId'=${finding.id} ORDER BY created_at ASC`;
  res.json({finding,events});
}));

router.get('/spreadsheet-import/:id/findings/:findingId/rows/:sourceRowId', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const job=await findImportJob(prisma,req.params.id);
  if(!job) throw new AppError(404,'Import job not found.','IMPORT_JOB_NOT_FOUND');
  const { readOnly }=assertInvestigationJobReadAccess(req.user,job);
  const reviewedJob=readOnly ? job : await ensureSpreadsheetInvestigation(prisma,job);
  const finding=(reviewedJob.payload?.investigation?.findings||[]).find(item=>item.id===req.params.findingId);
  if(!finding) throw new AppError(404,'Investigation finding is no longer available for this import.','IMPORT_FINDING_NOT_FOUND');
  if(![finding.sourceRowId,...(finding.sourceRowIds||[])].includes(req.params.sourceRowId)) throw new AppError(404,'This source row is not linked to the selected finding.','IMPORT_FINDING_ROW_NOT_FOUND');
  const all=reviewedJob.payload?.rows||[];
  const index=all.findIndex(row=>row.sourceRowId===req.params.sourceRowId);
  if(index<0) throw new AppError(410,'The linked source row is no longer available.','IMPORT_SOURCE_ROW_STALE');
  if(job.status==='confirmed'){
    const group=job.payload?.distribution?.shiftReports?.records?.find(item=>item.businessDate===all[index].businessDate&&item.shiftType===all[index].shiftType);
    const linked=job.payload?.importResults?.reportsCreated?.find(item=>item.businessDate===all[index].businessDate&&item.shiftType===all[index].shiftType);
    if(group&&linked?.reportId){
      const report=await prisma.shiftReport.findFirst({where:{id:linked.reportId,branchId:job.branchId,importJobId:job.id},select:{id:true}});
      if(report) return res.json({reportId:report.id,sourceRowId:req.params.sourceRowId,source:{sheet:all[index].sourceSheet,row:all[index].sourceRow,cells:all[index].sourceCells}});
    }
  }
  const limit=250;const offset=Math.floor(index/limit)*limit;
  res.json({findingId:finding.id,targetSourceRowId:req.params.sourceRowId,targetImportRowIndex:index,total:all.length,offset,limit,rows:all.slice(offset,offset+limit).map((row,relativeIndex)=>({...row,importRowIndex:offset+relativeIndex}))});
}));

router.patch('/spreadsheet-import/:id/findings/:findingId', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const input=z.object({status:z.enum(['Open','Under Review','Explained','Resolved','Unresolved']).optional(),note:z.string().trim().max(1200).optional(),supportingEvidence:z.string().trim().max(1200).optional()}).strict().refine(value=>Object.keys(value).length>0).parse(req.body);
  const job=await findImportJob(prisma,req.params.id);
  if(!job) throw new AppError(404,'Import job not found.','IMPORT_JOB_NOT_FOUND');
  assertInvestigationJobWriteAccess(req.user,job);
  const updated=await prisma.$transaction(async tx=>{
    const [locked]=await tx.$queryRaw`SELECT payload FROM spreadsheet_import_jobs WHERE id=${job.id} FOR UPDATE`;
    const payload=locked?.payload;
    const findings=payload?.investigation?.findings||[];
    const index=findings.findIndex(item=>item.id===req.params.findingId);
    if(index<0) throw new AppError(404,'Investigation finding is no longer available for this import.','IMPORT_FINDING_NOT_FOUND');
    const finding={...findings[index]};
    const priorStatus=finding.status||'Open';
    if(input.status) finding.status=input.status;
    if(input.note||input.supportingEvidence){
      finding.comments=[...(finding.comments||[]),{id:randomBytes(12).toString('hex'),actorId:req.user.sub,note:input.note||null,supportingEvidence:input.supportingEvidence||null,createdAt:new Date().toISOString()}];
    }
    finding.updatedAt=new Date().toISOString();
    findings[index]=finding;
    payload.investigation.findings=findings;
    payload.reviewSummary=summarizeSpreadsheetImportReview(payload);
    await tx.$executeRaw`UPDATE spreadsheet_import_jobs SET payload=${JSON.stringify(payload)}::jsonb,updated_at=NOW() WHERE id=${job.id}`;
    const actor=await tx.staffUser.findUnique({where:{id:req.user.sub},select:{fullName:true}});
    if(input.status&&input.status!==priorStatus) await tx.accountAuditEvent.create({data:{actorId:req.user.sub,branchId:job.branchId,action:'spreadsheet_import.investigation.status_changed',details:{jobId:job.id,findingId:finding.id,sourceRowId:finding.sourceRowId,fromStatus:priorStatus,toStatus:input.status,actorName:actor?.fullName||null}}});
    if(input.note||input.supportingEvidence) await tx.accountAuditEvent.create({data:{actorId:req.user.sub,branchId:job.branchId,action:'spreadsheet_import.investigation.comment_added',details:{jobId:job.id,findingId:finding.id,sourceRowId:finding.sourceRowId,note:input.note||null,supportingEvidence:input.supportingEvidence||null,actorName:actor?.fullName||null}}});
    return finding;
  });
  res.json({finding:updated});
}));

router.patch('/spreadsheet-import/:id/rows/:rowIndex', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const changes = z.object({ businessDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), shiftType:z.enum(['morning','night']).optional(), productId:z.string().trim().min(1).nullable().optional(), productName: z.string().trim().min(1).max(200).optional(), remarks:z.string().max(1000).nullable().optional(), kg:z.number().nonnegative().max(1_000_000).nullable().optional(), beginningQty: z.number().int().min(0).optional(), producedQty: z.number().int().min(0).optional(), pullOutQty: z.number().int().min(0).optional(), deliveryReturnQty: z.number().int().min(0).optional(), endingQty: z.number().int().min(0).optional(), quantitySold: z.number().int().min(0).optional(), unitPrice: z.number().nonnegative().max(1_000_000).optional(), totalAmount: z.number().nonnegative().max(10_000_000).optional(), deliveryReturnDisposition: z.enum(['delivery_out','returns_in','exclude_from_stock_reconciliation']).optional() }).strict().refine(value => Object.keys(value).length > 0).parse(req.body);
  const job = await findImportJob(prisma, req.params.id);
  if (!job || !['review_ready','confirmed'].includes(job.status)) throw new AppError(404, 'Editable import job not found.', 'IMPORT_JOB_NOT_EDITABLE');
  assertOperationalBranchAccess(req.user,job.branchId);
  const index = Number(req.params.rowIndex);
  const originalPayloadSnapshot = JSON.stringify(job.payload);
  const originalRows = structuredClone(job.payload.rows || []);
  const payload = structuredClone(job.payload);
  if (!Number.isInteger(index) || index < 0 || index >= payload.rows.length) throw new AppError(404, 'Import row not found.', 'IMPORT_ROW_NOT_FOUND');
  const row = payload.rows[index]; const corrections = { ...(row.corrections || {}) };
  const correctedChanges = { ...changes };
  const branch=await prisma.branch.findUnique({where:{id:job.branchId},select:{id:true,name:true}});
  const products=await prisma.product.findMany({where:{status:'active',OR:[{branchId:job.branchId},{branchId:null}]},select:{id:true,name:true,branchId:true,sellingPrice:true,unit:true}});
  if (changes.productId) {
    const selectedProduct=products.find(product=>product.id===changes.productId);
    if (!selectedProduct) throw new AppError(400,'Choose an active product from this bakery or its shared catalog.','IMPORT_PRODUCT_MAPPING_INVALID');
    correctedChanges.productName=selectedProduct.name;
  }
  const actor=await prisma.staffUser.findUnique({where:{id:req.user.sub},select:{fullName:true}});
  const reviewedAt=new Date().toISOString();
  for (const [field, value] of Object.entries(correctedChanges)) {
    const priorCorrection=corrections[field];
    corrections[field] = { original: priorCorrection?.original ?? row.originalValues?.[field] ?? row[field] ?? null, corrected: value, reviewerId:req.user.sub, reviewerName:actor?.fullName||null, reviewedAt, sourceCell:row.sourceCells?.[field]||null };
    row[field] = value;
    row.validationIssues=(row.validationIssues||[]).filter(issue=>issue.field!==field);
  }
  if (Object.hasOwn(changes,'kg')) row.unit=row.kg!=null&&row.kg>0?'kg':'piece';
  row.amountMatches = Number.isFinite(row.totalAmount) && Number.isFinite(row.quantitySold) && Number.isFinite(row.unitPrice)
    && Math.abs(row.totalAmount - row.quantitySold * row.unitPrice) <= 0.011;
  row.movementMatchesWithoutDeliveryReturn=[row.beginningQty,row.producedQty,row.pullOutQty,row.deliveryReturnQty,row.endingQty,row.quantitySold].every(Number.isFinite)
    && row.deliveryReturnQty===0&&row.beginningQty+row.producedQty-row.pullOutQty-row.endingQty-row.quantitySold===0;
  row.productKey = normalizeProductName(row.productName);
  row.corrections=corrections;
  if (changes.productName !== undefined && changes.productId === undefined) row.productId = null;
  payload.rows[index] = row;
  const plan=buildShiftWorkbookPlan({fileName:payload.source.fileName,contentHash:payload.source.sha256,sheetSummaries:payload.sheets,rows:payload.rows},{branchId:job.branchId,branchName:branch?.name||'',products});
  const recalculated=buildSpreadsheetInvestigation({jobId:job.id,plan,previous:payload.investigation});
  const priorFindings=new Map((payload.investigation?.findings||[]).map(item=>[item.id,item]));
  const changedSourceRowId=row.sourceRowId;
  const findingAffectsChangedRow=finding=>finding?.sourceRowId===changedSourceRowId
    ||finding?.sourceRowIds?.includes(changedSourceRowId)
    ||finding?.source?.sourceRowId===changedSourceRowId
    ||finding?.source?.sourceRowIds?.includes(changedSourceRowId)
    ||finding?.source?.supportingRows?.some(source=>source?.sourceRowId===changedSourceRowId);
  const recalculatedFindings=recalculated.investigation.findings.map(item=>{
    const prior=priorFindings.get(item.id);
    const affected=prior&&findingAffectsChangedRow(prior);
    return prior&&!affected?{...item,explanation:prior.explanation,explanationSource:prior.explanationSource,interpretationSource:prior.interpretationSource,aiInterpretation:prior.aiInterpretation,aiPossibleHypotheses:prior.aiPossibleHypotheses,aiRecommendedChecks:prior.aiRecommendedChecks,possibleExplanations:prior.possibleExplanations,recommendedActions:prior.recommendedActions}:item;
  });
  const recalculatedFindingIds=new Set(recalculated.investigation.findings.map(item=>item.id));
  const unrelatedPriorFindings=[...(payload.investigation?.findings||[])].filter(finding=>!recalculatedFindingIds.has(finding.id)&&!findingAffectsChangedRow(finding));
  const findings=[...recalculatedFindings,...unrelatedPriorFindings];
  const investigation={...recalculated.investigation,findings,ai:{...(payload.investigation?.ai||{}),status:payload.investigation?.ai?.status==='analyzed'?'analyzed':'deterministic_only',result:'recalculated_after_correction',updatedAfterCorrectionAt:new Date().toISOString(),message:'Deterministic findings were recalculated after the saved correction. Affected explanations use deterministic wording until a new authorized analysis.'}};
  const updatedPayload={...payload,...plan,rows:recalculated.rows,investigation};
  updatedPayload.reviewSummary=summarizeSpreadsheetImportReview(updatedPayload);
  let result;
  try {
  result=await prisma.$transaction(async tx=>{
    const [locked]=await tx.$queryRaw`SELECT status,payload FROM spreadsheet_import_jobs WHERE id=${job.id} FOR UPDATE`;
    if(locked?.status!==job.status) throw new AppError(409,'This import changed in another request. Refresh the source rows before saving.','IMPORT_ROW_VERSION_CONFLICT');
    if(JSON.stringify(locked?.payload)!==originalPayloadSnapshot) throw new AppError(409,'Another reviewer changed this import. Refresh the source rows before saving.','IMPORT_ROW_VERSION_CONFLICT');
    const payloadToSave={...updatedPayload};
    if(job.status==='confirmed'){
      const eligibleSourceRows=payloadToSave.rows.filter(source=>source.excluded!==true);
      const draftState=classifyDraftImportRows(eligibleSourceRows);
      const outcomeById=new Map(draftState.outcomes.map(outcome=>[outcome.sourceRowId,outcome]));
      for(const source of payloadToSave.rows.filter(source=>source.excluded===true))outcomeById.set(source.sourceRowId||`${source.sourceSheet}:${source.sourceRow}`,{sourceRowId:source.sourceRowId,disposition:'pending_review',reasons:['This source row was explicitly excluded from the strict import.']});
      const oldRows=originalRows;
      const draftReports=await tx.shiftReport.findMany({where:{branchId:job.branchId,importJobId:job.id},select:{id:true,businessDate:true,shiftType:true,status:true}});
      const reportByKey=new Map(draftReports.map(report=>[`${report.businessDate.toISOString().slice(0,10)}:${report.shiftType}`,report]));
      const eligibleRows=payloadToSave.rows.filter(source=>source.excluded!==true&&outcomeById.get(source.sourceRowId||`${source.sourceSheet}:${source.sourceRow}`)?.disposition==='draft_linked');
      const groups=new Map();
      for(const source of eligibleRows){const key=`${source.businessDate}:${source.shiftType}`;groups.set(key,[...(groups.get(key)||[]),source]);}
      for(const [key,group] of groups){
        const [businessDate,shiftType]=key.split(':');
        let report=reportByKey.get(key);
        if(!report){
          const existing=await tx.shiftReport.findUnique({where:{branchId_businessDate_shiftType:{branchId:job.branchId,businessDate:validateBusinessDate(businessDate),shiftType}},select:{id:true,importJobId:true,status:true}});
          if(existing){for(const source of group){const outcome=outcomeById.get(source.sourceRowId||`${source.sourceSheet}:${source.sourceRow}`);outcome.disposition='pending_review';outcome.reasons.push('A shift report already exists for this bakery, date, and shift.');}continue;}
          const requestHash=createHash('sha256').update(JSON.stringify({jobId:job.id,branchId:job.branchId,date:businessDate,shift:shiftType})).digest('hex');
          report=await tx.shiftReport.create({data:{branchId:job.branchId,businessDate:validateBusinessDate(businessDate),shiftType,reporterId:req.user.sub,importJobId:job.id,idempotencyKey:`spreadsheet:${job.id}:${businessDate}:${shiftType}`,requestHash,notes:`Imported from ${job.sourceFileName}. Draft — Needs Review. Source rows remain linked to this import job.`}});
          await tx.shiftReportEvent.create({data:{reportId:report.id,actorId:req.user.sub,toStatus:'draft',action:'spreadsheet_import_draft_completed_after_review',note:`Import ${job.id}`}});
          reportByKey.set(key,report);
        }
        if(report.status!=='draft') throw new AppError(409,'Imported source rows can only update a draft Shift Report.','IMPORT_REPORT_NOT_DRAFT');
        for(const source of group){
          const line={
            productNameSnapshot:source.productName,kg:source.kg,beginningQty:source.beginningQty,producedQty:source.producedQty,pullOutQty:source.pullOutQty,
            deliveryOutQty:source.deliveryReturnDisposition==='delivery_out'?source.deliveryReturnQty:0,
            returnsInQty:source.deliveryReturnDisposition==='returns_in'?source.deliveryReturnQty:0,
            endingBalance:source.endingQty,inventoryCounted:true,openingStockSource:'manual',
            openingStockExplanation:`Historical source ${job.sourceFileName}; worksheet ${source.sourceSheet}, row ${source.sourceRow}.`,
            discrepancyExplanation:null,sourceRemarks:source.remarks?.trim()||null,quantitySold:source.quantitySold,
            unitPrice:source.unitPrice.toFixed(2),lineTotal:source.totalAmount.toFixed(2),
          };
          await tx.shiftReportProductSale.upsert({where:{reportId_productId:{reportId:report.id,productId:source.productId}},create:{...line,reportId:report.id,productId:source.productId},update:line});
          const outcome=outcomeById.get(source.sourceRowId||`${source.sourceSheet}:${source.sourceRow}`);
          outcome.reportId=report.id;
        }
      }
      for(const prior of oldRows){
        const oldOutcome=prior.importOutcome;
        if(!oldOutcome?.reportId||!prior.productId) continue;
        const current=payloadToSave.rows.find(source=>source.sourceRowId===prior.sourceRowId);
        const currentOutcome=current&&outcomeById.get(current.sourceRowId||`${current.sourceSheet}:${current.sourceRow}`);
        if(!currentOutcome||currentOutcome.disposition!=='draft_linked'||current.productId!==prior.productId||currentOutcome.reportId!==oldOutcome.reportId){
          await tx.shiftReportProductSale.deleteMany({where:{reportId:oldOutcome.reportId,productId:prior.productId}});
        }
      }
      for(const source of payloadToSave.rows){const outcome=outcomeById.get(source.sourceRowId||`${source.sourceSheet}:${source.sourceRow}`);source.importOutcome=outcome||{sourceRowId:source.sourceRowId,disposition:'pending_review',reasons:['Source record retained for manual review.']};}
      const allReports=[...reportByKey.values()];
      payloadToSave.reviewSummary={...payloadToSave.reviewSummary,draftEligibleRowCount:payloadToSave.rows.filter(source=>source.importOutcome?.disposition==='draft_linked').length,pendingReviewRowCount:payloadToSave.rows.filter(source=>source.importOutcome?.disposition!=='draft_linked').length,expectedDraftReports:allReports.length,reportLinkedRowCount:payloadToSave.rows.filter(source=>source.importOutcome?.disposition==='draft_linked').length};
      payloadToSave.importResults={...(payload.importResults||{}),reportsCreated:allReports.map(report=>({reportId:report.id,businessDate:report.businessDate.toISOString?.().slice(0,10)||String(report.businessDate).slice(0,10),shiftType:report.shiftType,status:'draft',reviewRequired:true})),reviewSummary:payloadToSave.reviewSummary,pendingReviewRowCount:payloadToSave.reviewSummary.pendingReviewRowCount,draftEligibleRowCount:payloadToSave.reviewSummary.draftEligibleRowCount,expectedDraftReports:allReports.length};
    }
    const changed=await tx.$executeRaw`UPDATE spreadsheet_import_jobs SET payload=${JSON.stringify(payloadToSave)}::jsonb,distribution=${JSON.stringify(plan.distribution)}::jsonb,updated_at=NOW() WHERE id=${job.id} AND status=${job.status}`;
    if(changed===0) throw new AppError(409,'This import changed in another request. Refresh the source rows before saving.','IMPORT_ROW_VERSION_CONFLICT');
    await tx.accountAuditEvent.create({data:{actorId:req.user.sub,branchId:job.branchId,action:'spreadsheet_import.row_corrected',details:{jobId:job.id,sourceRowId:changedSourceRowId,sheet:row.sourceSheet,row:row.sourceRow,reviewerName:actor?.fullName||null,corrections:Object.fromEntries(Object.keys(correctedChanges).map(field=>[field,corrections[field]]))}}});
    const currentRow=payloadToSave.rows[index];
    return {row:{...currentRow,importRowIndex:index},distribution:plan.distribution,warnings:plan.warnings,reviewSummary:payloadToSave.reviewSummary,investigation:payloadToSave.investigation};
  });
  } catch(error) {
    if(error?.code==='P2034'||error?.code==='40001'||error?.meta?.code==='40001'||error?.cause?.code==='40001') {
      throw new AppError(409,'Another reviewer changed this import. Refresh the source rows before saving.','IMPORT_ROW_VERSION_CONFLICT');
    }
    throw error;
  }
  res.json(result);
}));

router.post('/spreadsheet-import/:id/shifts/exclusion', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const input=z.object({businessDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),shiftType:z.enum(['morning','night']),excluded:z.boolean(),reason:z.string().trim().min(3).max(1000).optional()}).strict().parse(req.body);
  if(input.excluded&&!input.reason) throw new AppError(400,'Provide a reason before excluding a shift.','IMPORT_EXCLUSION_REASON_REQUIRED');
  const job=await findImportJob(prisma,req.params.id);
  if(!job||job.status!=='review_ready') throw new AppError(404,'Editable import job not found.','IMPORT_JOB_NOT_EDITABLE');
  assertOperationalBranchAccess(req.user,job.branchId);
  const payload=job.payload||{};
  const matching=payload.rows.filter(row=>row.businessDate===input.businessDate&&row.shiftType===input.shiftType);
  if(!matching.length) throw new AppError(404,'No source rows were found for this shift.','IMPORT_SHIFT_NOT_FOUND');
  const actor=await prisma.staffUser.findUnique({where:{id:req.user.sub},select:{fullName:true}});
  const reviewedAt=new Date().toISOString();
  for(const row of matching){
    row.excluded=input.excluded;
    row.exclusion=input.excluded?{reason:input.reason,reviewerId:req.user.sub,reviewerName:actor?.fullName||null,reviewedAt}:null;
  }
  payload.reviewSummary=summarizeSpreadsheetImportReview(payload);
  await prisma.$transaction(async tx=>{
    await tx.$executeRaw`UPDATE spreadsheet_import_jobs SET payload=${JSON.stringify(payload)}::jsonb,updated_at=NOW() WHERE id=${job.id} AND status='review_ready'`;
    await tx.accountAuditEvent.create({data:{actorId:req.user.sub,branchId:job.branchId,action:input.excluded?'spreadsheet_import.shift_excluded':'spreadsheet_import.shift_included',details:{jobId:job.id,businessDate:input.businessDate,shiftType:input.shiftType,reason:input.excluded?input.reason:null,sourceRowIds:matching.map(row=>row.sourceRowId),reviewerName:actor?.fullName||null,reviewedAt}}});
  });
  res.json({businessDate:input.businessDate,shiftType:input.shiftType,excluded:input.excluded,reviewSummary:payload.reviewSummary});
}));

router.post('/spreadsheet-import/:id/confirm', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const input = z.object({ mode: z.enum(['strict','draft_with_issues','historical_import']).optional(), approveNewCatalogPricing: z.literal(true).optional(), acknowledgeUnresolvedIssues: z.literal(true).optional(), historicalImportAccepted: z.literal(true).optional(), confirmed: z.literal(true), manualFallbackApproved: z.boolean().optional() }).strict().parse(req.body);
  const job = await findImportJob(prisma, req.params.id);
  if (!job) throw new AppError(409, 'This import is not ready for confirmation.', 'IMPORT_NOT_READY');
  assertOperationalBranchAccess(req.user,job.branchId);
  if (job.status === 'confirmed') return res.json({ jobId: job.id, branchId: job.branchId, status: 'confirmed', ...(job.payload?.importResults || {}), historicalImportAcceptance:job.payload?.historicalImportAcceptance||null, idempotent: true, currentInventoryChanged: false, message: 'This import was already confirmed; existing reports were not duplicated.' });
  if (job.status !== 'review_ready') throw new AppError(409, 'This import is not ready for confirmation.', 'IMPORT_NOT_READY');
  const payload = job.payload;
  const historicalImport = input.mode === 'historical_import';
  if (!historicalImport && !['ai_analyzed','approved_cached_mapping'].includes(job.aiMetadata?.status) && input.manualFallbackApproved !== true) throw new AppError(409, 'This workbook did not use a live or approved cached Groq mapping. Explicitly approve deterministic/manual mapping before confirming.', 'IMPORT_MANUAL_FALLBACK_NOT_APPROVED');
  if (input.mode === 'draft_with_issues' || historicalImport) {
    const acceptedForLaterReview = historicalImport ? input.historicalImportAccepted === true : input.acknowledgeUnresolvedIssues === true;
    if (!acceptedForLaterReview) throw new AppError(400, 'Confirm that this historical import will remain unverified and its unresolved records will require later review.', 'HISTORICAL_IMPORT_ACCEPTANCE_REQUIRED');
    const result = await prisma.$transaction(async tx => {
      const [locked] = await tx.$queryRaw`SELECT status, payload FROM spreadsheet_import_jobs WHERE id=${job.id} FOR UPDATE`;
      if (locked?.status === 'confirmed') return { idempotent: true, ...(locked.payload?.importResults || {}), historicalImportAcceptance:locked.payload?.historicalImportAcceptance||null };
      if (locked?.status !== 'review_ready') throw new AppError(409, 'This import is not ready for confirmation.', 'IMPORT_NOT_READY');
      let confirmedPayload = locked.payload || payload;
      const branch = await tx.branch.findUnique({ where: { id: job.branchId, status: 'active' } });
      if (!branch) throw new AppError(409, 'The target bakery is no longer active.', 'IMPORT_BRANCH_INACTIVE');
      const catalog = await tx.product.findMany({ where: { status: 'active', OR: [{ branchId: job.branchId }, { branchId: null }] }, select: { id: true, name: true, branchId: true, unit: true } });
      const catalogById = new Map(catalog.map(product => [product.id, product]));
      const actor=await tx.staffUser.findUnique({where:{id:req.user.sub},select:{fullName:true}});
      const rows = (confirmedPayload.rows || []).map(row => ({
        ...row,
        ...(row.excluded ? { priorStrictExclusion: row.exclusion || null, wasExcludedFromStrictImport: true } : {}),
        excluded: false,
        exclusion: null,
      }));
      const classification = classifyDraftImportRows(rows);
      const outcomesById = new Map(classification.outcomes.map(outcome => [outcome.sourceRowId, outcome]));
      for (const row of rows) {
        const outcome = outcomesById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`);
        const product = row.productId ? catalogById.get(row.productId) : null;
        if (outcome?.disposition === 'draft_linked' && (!product || (product.branchId && product.branchId !== job.branchId))) {
          outcome.disposition = 'pending_review';
          outcome.reasons.push('The matched product is no longer active in the assigned bakery catalog.');
        }
      }
      const eligibleRows = rows.filter(row => outcomesById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`)?.disposition === 'draft_linked');
      const groupsByShift = new Map();
      for (const row of eligibleRows) {
        const key = `${row.businessDate}:${row.shiftType}`;
        groupsByShift.set(key, [...(groupsByShift.get(key) || []), row]);
      }
      const reportGroups = [];
      for (const [key, groupRows] of groupsByShift) {
        const [businessDate, shiftType] = key.split(':');
        const existingReport = await tx.shiftReport.findUnique({ where: { branchId_businessDate_shiftType: { branchId: job.branchId, businessDate: validateBusinessDate(businessDate), shiftType } }, select: { id: true, importJobId: true, status: true } });
        if (existingReport) {
          for (const row of groupRows) {
            const outcome = outcomesById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`);
            outcome.disposition = 'pending_review';
            outcome.reasons.push('A shift report already exists for this bakery, date, and shift.');
          }
          continue;
        }
        reportGroups.push({ businessDate, shiftType, rows: groupRows });
      }
      const reportsCreated = [];
      for (const group of reportGroups) {
        const date = validateBusinessDate(group.businessDate);
        const requestHash = createHash('sha256').update(JSON.stringify({ jobId: job.id, branchId: job.branchId, date: group.businessDate, shift: group.shiftType })).digest('hex');
        const report = await tx.shiftReport.create({ data: {
          branchId: job.branchId, businessDate: date, shiftType: group.shiftType, reporterId: req.user.sub,
          importJobId: job.id, idempotencyKey: `spreadsheet:${job.id}:${group.businessDate}:${group.shiftType}`, requestHash,
          notes: `Imported from ${job.sourceFileName}. Draft — Needs Review. Source rows that could not safely form report lines remain in this import job. No financial or inventory transactions were posted.`,
        } });
        const lineData = group.rows.map(row => ({
          reportId: report.id, productId: row.productId, productNameSnapshot: row.productName, kg: row.kg,
          beginningQty: row.beginningQty, producedQty: row.producedQty, pullOutQty: row.pullOutQty,
          deliveryOutQty: row.deliveryReturnDisposition === 'delivery_out' ? row.deliveryReturnQty : 0,
          returnsInQty: row.deliveryReturnDisposition === 'returns_in' ? row.deliveryReturnQty : 0,
          endingBalance: row.endingQty, inventoryCounted: true, openingStockSource: 'manual',
          openingStockExplanation: `Historical source ${job.sourceFileName}; worksheet ${row.sourceSheet}, row ${row.sourceRow}.`,
          discrepancyExplanation: null, sourceRemarks: row.remarks?.trim() || null,
          quantitySold: row.quantitySold, unitPrice: row.unitPrice.toFixed(2), lineTotal: row.totalAmount.toFixed(2),
        }));
        if (lineData.length) await tx.shiftReportProductSale.createMany({ data: lineData });
        await tx.shiftReportEvent.create({ data: { reportId: report.id, actorId: req.user.sub, toStatus: 'draft', action: 'spreadsheet_imported_draft_review_required', note: `Import ${job.id}` } });
        for (const row of group.rows) {
          const outcome = outcomesById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`);
          outcome.reportId = report.id;
        }
        reportsCreated.push({ reportId: report.id, businessDate: group.businessDate, shiftType: group.shiftType, lineCount: group.rows.length, status: 'draft', reviewRequired: true });
      }
      const finalized = classifyDraftImportRows(rows);
      const pendingRows = rows.length - reportsCreated.reduce((sum, report) => sum + report.lineCount, 0);
      const reviewSummary = {
        ...summarizeSpreadsheetImportReview({ ...confirmedPayload, rows }),
        draftEligibleRowCount: rows.length - pendingRows,
        pendingReviewRowCount: pendingRows,
        expectedDraftReports: reportsCreated.length,
        unverifiedProposedProductCount: finalized.unverifiedProposedProductCount,
        importedRowCount: rows.length,
        reportLinkedRowCount: rows.length - pendingRows,
      };
      for (const row of rows) {
        const outcome = outcomesById.get(row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`);
        row.importOutcome = outcome || { sourceRowId: row.sourceRowId, disposition: 'pending_review', reasons: ['Source record retained for manual review.'] };
      }
      const distributionReport = {
        products: { created: [], matched: [], sourceRows: rows.length, unverifiedProposalsRetained: reviewSummary.unverifiedProposedProductCount },
        shiftReports: { created: reportsCreated, approvedAutomatically: 0 },
        sourceRows: { total: rows.length, draftLinked: reviewSummary.reportLinkedRowCount, pendingReview: reviewSummary.pendingReviewRowCount },
        posSalesCreated: 0, inventoryMovementsCreated: 0, currentInventoryChanged: false,
        approvedAnalyticsRowsCreated: 0, forecastEligibleReportsCreated: 0,
      };
      const acceptance = { mode: historicalImport ? 'historical_import_review_later' : 'draft_with_issues', accepted: true, acceptedUnresolvedForLaterReview: true, actorId: req.user.sub, actorName:actor?.fullName||null, acceptedAt: new Date().toISOString(), unresolvedFindingCount: reviewSummary.unresolvedFindingCount, pendingReviewRowCount: reviewSummary.pendingReviewRowCount };
      const updatedPayload = { ...confirmedPayload, rows, reviewSummary, historicalImportAcceptance: acceptance,
        importResults: { productsCreated: 0, reportsCreated, distributionReport, reviewSummary, pendingReviewRowCount: reviewSummary.pendingReviewRowCount, draftEligibleRowCount: reviewSummary.reportLinkedRowCount, expectedDraftReports: reportsCreated.length } };
      await updateImportJob(tx, job.id, { status: 'confirmed', stage: 'completed', progress: 100, confirmedAt: new Date(), payload: updatedPayload });
      await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, branchId: job.branchId, action: 'spreadsheet_import.confirmed_with_issues', details: { jobId: job.id, sourceHash: job.sourceHash, mode: acceptance.mode, sourceRows: rows.length, draftLinkedRows: reviewSummary.reportLinkedRowCount, pendingReviewRows: reviewSummary.pendingReviewRowCount, unresolvedBlockingRows: reviewSummary.blockingRecordCount, draftReports: reportsCreated.length, unverifiedProductProposals: reviewSummary.unverifiedProposedProductCount, historicalImportAcceptance:acceptance } } });
      return { ...updatedPayload.importResults, historicalImportAcceptance: acceptance };
    }, { isolationLevel: 'Serializable', timeout: 120_000 });
    return res.json({ jobId: job.id, branchId: job.branchId, status: 'confirmed', ...result, idempotent: result.idempotent || undefined, posSalesCreated: 0, currentInventoryChanged: false, message: result.idempotent ? 'This import was already confirmed; existing reports were not duplicated.' : 'Historical source rows were saved without marking findings as reviewed. Eligible rows remain in draft reports; other rows remain in the pending-review queue. No financial or inventory transactions were posted.' });
  }
  if (input.approveNewCatalogPricing !== true) throw new AppError(400, 'Confirm that proposed catalog prices are verified before using strict import.', 'IMPORT_PRICE_APPROVAL_REQUIRED');
  let reviewSummary;
  try { reviewSummary=assertSpreadsheetImportReviewable(payload); }
  catch(error) { throw new AppError(409,error.message,error.code||'IMPORT_VALIDATION_BLOCKED'); }
  const includedRows=payload.rows.filter(row=>row.excluded!==true);
  const includedShiftKeys=new Set(includedRows.map(row=>`${row.businessDate}:${row.shiftType}`));
  const summaries = await prisma.$transaction(async tx => {
    const branch = await tx.branch.findUnique({ where: { id: job.branchId, status: 'active' } });
    if (!branch) throw new AppError(409, 'The target bakery is no longer active.', 'IMPORT_BRANCH_INACTIVE');
    const catalog = await tx.product.findMany({ where: { status: 'active', OR: [{ branchId: job.branchId }, { branchId: null }] }, select: { id: true, name: true, branchId: true, unit: true } });
    const catalogByKey = new Map();
    const productById = new Map(catalog.map(product => [product.id, product]));
    for (const product of catalog) { const key = normalizeProductName(product.name); catalogByKey.set(key, [...(catalogByKey.get(key) || []), product]); }
    const resolveExisting = name => { const candidates = catalogByKey.get(normalizeProductName(name)) || []; const local = candidates.filter(product => product.branchId === job.branchId); const shared = candidates.filter(product => product.branchId == null); const matches = local.length ? local : shared.length ? shared : candidates; if (matches.length > 1) throw new AppError(409, `More than one product matches ${name}; resolve the mapping before confirming.`, 'IMPORT_PRODUCT_AMBIGUOUS'); return matches[0] || null; };
    for (const group of payload.distribution.shiftReports.records) {
      if(!includedShiftKeys.has(`${group.businessDate}:${group.shiftType}`)) continue;
      const keys = includedRows.filter(row => row.businessDate === group.businessDate && row.shiftType === group.shiftType).map(row => normalizeProductName(row.productName));
      if (new Set(keys).size !== keys.length) throw new AppError(409, `The ${group.businessDate} ${group.shiftType} report has duplicate product lines. Resolve duplicates before confirming.`, 'IMPORT_DUPLICATE_PRODUCT');
    }
    const newProductSources = new Map();
    for (const row of includedRows) if (!row.productId && !resolveExisting(row.productName)) newProductSources.set(normalizeProductName(row.productName), newProductSources.get(normalizeProductName(row.productName)) || row);
    const newNames = [...newProductSources.values()].map(row => row.productName.trim());
    const productsCreated=[];
    for (let start = 0; start < newNames.length; start += 500) {
      const chunk = newNames.slice(start, start + 500);
      const created = await tx.product.createManyAndReturn({ data: chunk.map(name => { const row = newProductSources.get(normalizeProductName(name)); return { name, unit: row.unit || 'piece', sellingPrice: row.unitPrice.toFixed(2), branchId: job.branchId, status: 'active', description: `Created from approved historical import job ${job.id}; source ${job.sourceFileName}; hash ${job.sourceHash}` }; }) });
      for (const product of created) { productById.set(product.id, product); productsCreated.push({id:product.id,name:product.name,branchId:product.branchId}); }
    }
    const productByKey = new Map([...productById.values()].map(product => [normalizeProductName(product.name), product]));
    const reportsCreated = [];
    const groups = payload.distribution.shiftReports.records.filter(group=>includedShiftKeys.has(`${group.businessDate}:${group.shiftType}`));
    for (const group of groups) {
      const date = validateBusinessDate(group.businessDate);
      const key = `spreadsheet:${job.id}:${group.businessDate}:${group.shiftType}`;
      const requestHash = createHash('sha256').update(JSON.stringify({ jobId: job.id, branchId: job.branchId, date: group.businessDate, shift: group.shiftType })).digest('hex');
      const report = await tx.shiftReport.create({ data: { branchId: job.branchId, businessDate: date, shiftType: group.shiftType, reporterId: req.user.sub, importJobId: job.id, idempotencyKey: key, requestHash, notes: `Imported from ${job.sourceFileName}. Import job ${job.id}. Cash/payment totals were not present in the source workbook.` } });
      const rows = includedRows.filter(row => row.businessDate === group.businessDate && row.shiftType === group.shiftType);
      for (let start = 0; start < rows.length; start += 500) {
        const lineData = rows.slice(start, start + 500).map(row => {
          const product = row.productId ? productById.get(row.productId) : productByKey.get(normalizeProductName(row.productName));
          if (!product || (product.branchId && product.branchId !== job.branchId)) throw new AppError(409, `Product mapping for ${row.productName} is invalid for the target bakery.`, 'IMPORT_PRODUCT_MAPPING_INVALID');
          return { reportId: report.id, productId: product.id, productNameSnapshot: row.productName, kg: row.kg, beginningQty: row.beginningQty, producedQty: row.producedQty, pullOutQty: row.pullOutQty, deliveryOutQty: row.deliveryReturnDisposition === 'delivery_out' ? row.deliveryReturnQty : 0, returnsInQty: row.deliveryReturnDisposition === 'returns_in' ? row.deliveryReturnQty : 0, endingBalance: row.endingQty, inventoryCounted: true, openingStockSource: 'manual', openingStockExplanation: `Historical workbook ${job.sourceFileName}; source cell detail is retained in import history (${row.deliveryReturnDisposition || 'no delivery/return quantity'}).`, sourceRemarks:row.remarks?.trim()||null, quantitySold: row.quantitySold, unitPrice: row.unitPrice.toFixed(2), lineTotal: row.totalAmount.toFixed(2) };
        });
        await tx.shiftReportProductSale.createMany({ data: lineData });
      }
      await tx.shiftReportEvent.create({ data: { reportId: report.id, actorId: req.user.sub, toStatus: 'draft', action: 'spreadsheet_imported_draft', note: `Import ${job.id}` } });
      reportsCreated.push({ reportId: report.id, businessDate: group.businessDate, shiftType: group.shiftType, lineCount: rows.length, status: 'draft' });
    }
    const newProductIds=new Set(productsCreated.map(product=>product.id));
    const productsMatched=new Map();
    for(const row of includedRows){const product=row.productId?productById.get(row.productId):productByKey.get(normalizeProductName(row.productName));if(product&&!newProductIds.has(product.id)){const matched=productsMatched.get(product.id)||{id:product.id,name:product.name,branchId:product.branchId,sourceRows:0};matched.sourceRows+=1;productsMatched.set(product.id,matched);}}
    const importedSales=Number(includedRows.reduce((sum,row)=>sum+row.totalAmount,0).toFixed(2));
    const producedQty=includedRows.reduce((sum,row)=>sum+row.producedQty,0);
    const importedRows=includedRows.length;
    const flaggedRows=new Set((payload.warnings||[]).filter(warning=>Number.isInteger(warning.row)).map(warning=>`${warning.sheet}:${warning.row}`)).size;
    const distributionReport={
      products:{created:productsCreated,matched:[...productsMatched.values()],sourceRows:importedRows},
      shiftReports:{created:reportsCreated,approvedAutomatically:0},
      salesRevenue:{reportLines:importedRows,reportedProductSales:importedSales,posTransactionsCreated:0,availability:'eligible only after normal Shift Report approval'},
      historicalInventory:{valuesLinkedToReportLines:importedRows,currentBalancesChanged:false,inventoryMovementsCreated:0},
      production:{historicalProducedQuantity:producedQty,valuesLinkedToReportLines:importedRows},
      financialAnalytics:{sourceBackedDraftReports:reportsCreated.length,approvedAnalyticsRowsCreated:0,reason:'Draft reports are excluded until normal approval.'},
      forecasting:{eligibleReportsCreated:0,reason:'Imported reports remain drafts; normal approval is required.'},
      purchasing:{recordsCreated:0,reason:'No source-backed supplier procurement data.'},
      ingredientsAndRecipes:{recordsCreated:0,reason:'No explicit ingredient or recipe data was supplied.'},
      expensesAndPayments:{recordsCreated:0,reason:'No source-backed expense, cash collection, or payment breakdown data was supplied.'},
      flaggedSourceRows:flaggedRows,sourceRowsImported:importedRows,sourceRowsExcluded:reviewSummary.excludedRowCount,
    };
    const excludedShifts=[...new Map(payload.rows.filter(row=>row.excluded===true).map(row=>[`${row.businessDate}:${row.shiftType}`,{businessDate:row.businessDate,shiftType:row.shiftType,reason:row.exclusion?.reason||null,sourceRowCount:payload.rows.filter(item=>item.businessDate===row.businessDate&&item.shiftType===row.shiftType).length}])).values()];
    const finalReviewSummary={...reviewSummary,importedRowCount:importedRows,importedShiftCount:groups.length};
    await updateImportJob(tx, job.id, { status: 'confirmed', stage: 'completed', progress: 100, confirmedAt: new Date(), payload: { ...payload, importResults: { productsCreated: newNames.length, reportsCreated, distributionReport, reviewSummary:finalReviewSummary, excludedShifts } } });
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, branchId: job.branchId, action: 'spreadsheet_import.confirmed', details: { jobId: job.id, sourceHash: job.sourceHash, rows: importedRows, excludedRows:reviewSummary.excludedRowCount, reports: reportsCreated.length } } });
    return { productsCreated: newNames.length, reportsCreated, distributionReport, reviewSummary:finalReviewSummary, excludedShifts };
  }, { isolationLevel: 'Serializable', timeout: 120_000 });
  res.json({ jobId: job.id, branchId: job.branchId, status: 'confirmed', productsCreated: summaries.productsCreated, reportsCreated: summaries.reportsCreated, distributionReport:summaries.distributionReport, posSalesCreated: 0, purchasingCreated: 0, currentInventoryChanged: false, message: input.confirmed ? 'Imported Shift Reports are drafts; review and approval remain separate.' : undefined });
}));

router.post('/spreadsheet-import/:id/approve-drafts', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const job = await findImportJob(prisma, req.params.id);
  if (!job || job.status !== 'confirmed') throw new AppError(409, 'Only a saved import can be approved into draft Shift Reports.', 'IMPORT_NOT_READY');
  assertOperationalBranchAccess(req.user, job.branchId);
  let result;
  try {
    result = await prisma.$transaction(async tx => {
      const [locked] = await tx.$queryRaw`SELECT status,payload FROM spreadsheet_import_jobs WHERE id=${job.id} FOR UPDATE`;
      if (locked?.status !== 'confirmed') throw new AppError(409, 'This saved import is no longer available for draft approval.', 'IMPORT_NOT_READY');
      const payloadToSave = structuredClone(locked.payload || {});
      const originalRows = structuredClone(payloadToSave.rows || []);
      if (!originalRows.length) throw new AppError(409, 'This import has no saved source rows to approve.', 'IMPORT_ROWS_UNAVAILABLE');
      const branch = await tx.branch.findUnique({ where: { id: job.branchId, status: 'active' }, select: { id: true } });
      if (!branch) throw new AppError(409, 'The target bakery is no longer active.', 'IMPORT_BRANCH_INACTIVE');
      const products = await tx.product.findMany({
        where: { status: 'active', OR: [{ branchId: job.branchId }, { branchId: null }] },
        select: { id: true, branchId: true },
      });
      const allowedProductIds = new Set(products.map(product => product.id));
      const actor = await tx.staffUser.findUnique({ where: { id: req.user.sub }, select: { fullName: true } });
      const reconciliation = await reconcileConfirmedImportDrafts(tx, {
        job,
        originalRows,
        payloadToSave,
        actorId: req.user.sub,
        allowedProductIds,
        preserveNonDraftReports: true,
      });
      const reviewedAt = new Date().toISOString();
      payloadToSave.draftApproval = {
        lastActionAt: reviewedAt,
        lastActorId: req.user.sub,
        lastActorName: actor?.fullName || null,
        draftReportsCreated: reconciliation.newDraftReportCount,
        draftReportCount: reconciliation.reportCount,
        draftedRowCount: reconciliation.linkedRowCount,
        pendingReviewRowCount: payloadToSave.reviewSummary.pendingReviewRowCount,
        unresolvedFindingCount: payloadToSave.reviewSummary.unresolvedFindingCount,
      };
      await tx.$executeRaw`UPDATE spreadsheet_import_jobs SET payload=${JSON.stringify(payloadToSave)}::jsonb,updated_at=NOW() WHERE id=${job.id} AND status='confirmed'`;
      await tx.accountAuditEvent.create({ data: {
        actorId: req.user.sub,
        branchId: job.branchId,
        action: 'spreadsheet_import.draft_reports_approved',
        details: {
          jobId: job.id,
          sourceRowCount: originalRows.length,
          draftReportsCreated: reconciliation.newDraftReportCount,
          draftReportCount: reconciliation.reportCount,
          draftedRows: reconciliation.linkedRowCount,
          pendingReviewRows: payloadToSave.reviewSummary.pendingReviewRowCount,
          unresolvedFindingCount: payloadToSave.reviewSummary.unresolvedFindingCount,
          blockingRecordCount: payloadToSave.reviewSummary.blockingRecordCount,
          reviewerName: actor?.fullName || null,
        },
      } });
      return {
        jobId: job.id,
        branchId: job.branchId,
        status: 'confirmed',
        sourceRowCount: originalRows.length,
        draftReportsCreated: reconciliation.newDraftReportCount,
        draftReportCount: reconciliation.reportCount,
        draftedRowCount: reconciliation.linkedRowCount,
        pendingReviewRowCount: payloadToSave.reviewSummary.pendingReviewRowCount,
        unresolvedFindingCount: payloadToSave.reviewSummary.unresolvedFindingCount,
        blockingRecordCount: payloadToSave.reviewSummary.blockingRecordCount,
        reportsCreated: payloadToSave.importResults?.reportsCreated || [],
        reviewSummary: payloadToSave.reviewSummary,
        findingsChanged: false,
        catalogProductsCreated: 0,
        currentInventoryChanged: false,
        posSalesCreated: 0,
        forecastRowsCreated: 0,
      };
    }, { isolationLevel: 'Serializable', timeout: 120_000 });
  } catch (error) {
    if (error?.code === 'P2034' || error?.code === '40001' || error?.meta?.code === '40001' || error?.cause?.code === '40001') {
      throw new AppError(409, 'Another reviewer is saving this import. Refresh the review screen and try again.', 'IMPORT_ROW_VERSION_CONFLICT');
    }
    throw error;
  }
  res.json(result);
}));

function attendanceDayRange(value) {
  const date = value === undefined ? manilaBusinessDate() : value;
  validateBusinessDate(date);
  const start = new Date(`${date}T00:00:00.000+08:00`);
  return { date, start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

function cashierAttendanceBranchId(user) {
  const branchId = user.operationalBranchId;
  if (!branchId || branchId !== user.assignedBranchId || !(user.authorizedBranchIds || []).includes(branchId)) {
    throw new AppError(403, 'This cashier account has no active assigned branch.', 'ATTENDANCE_BRANCH_REQUIRED');
  }
  return branchId;
}

const attendanceActionBody = z.strictObject({});
const attendanceBranchInclude = { select: { id: true, name: true } };
const attendanceStaffInclude = { select: { id: true, fullName: true, username: true, role: true } };

router.get('/attendance/me', authenticate, allowRoles('cashier'), wrap(async (req,res) => {
  const { date, start, end } = attendanceDayRange();
  const [openRecord, records] = await Promise.all([
    prisma.attendanceRecord.findFirst({
      where: { staffId: req.user.sub, clockOutAt: null },
      orderBy: { clockInAt: 'desc' },
      include: { branch: attendanceBranchInclude },
    }),
    prisma.attendanceRecord.findMany({
      where: { staffId: req.user.sub, clockInAt: { gte: start, lt: end } },
      orderBy: { clockInAt: 'desc' },
      include: { branch: attendanceBranchInclude },
      take: 100,
    }),
  ]);
  res.json({ date, openRecord, records });
}));

router.post('/attendance/me/clock-in', authenticate, allowRoles('cashier'), validate(attendanceActionBody), wrap(async (req,res) => {
  const branchId = cashierAttendanceBranchId(req.user);
  try {
    const record = await prisma.$transaction(async tx => {
      const openRecord = await tx.attendanceRecord.findFirst({ where: { staffId: req.user.sub, clockOutAt: null }, select: { id: true } });
      if (openRecord) throw new AppError(409, 'You are already clocked in. Clock out before starting another attendance record.', 'ATTENDANCE_ALREADY_CLOCKED_IN');
      return tx.attendanceRecord.create({
        data: { staffId: req.user.sub, branchId, clockInAt: new Date() },
        include: { branch: attendanceBranchInclude },
      });
    }, { isolationLevel: 'Serializable' });
    res.status(201).json(record);
  } catch (error) {
    if (error?.code === 'P2002' || error?.code === 'P2034' || error?.code === '40001' || error?.meta?.code === '40001' || error?.cause?.code === '40001') {
      throw new AppError(409, 'You are already clocked in. Refresh your attendance status before trying again.', 'ATTENDANCE_ALREADY_CLOCKED_IN');
    }
    throw error;
  }
}));

router.post('/attendance/me/clock-out', authenticate, allowRoles('cashier'), validate(attendanceActionBody), wrap(async (req,res) => {
  const clockOutAt = new Date();
  try {
    const record = await prisma.$transaction(async tx => {
      const openRecord = await tx.attendanceRecord.findFirst({
        where: { staffId: req.user.sub, clockOutAt: null },
        orderBy: { clockInAt: 'desc' },
        select: { id: true },
      });
      if (!openRecord) throw new AppError(409, 'You do not have an open attendance record to clock out.', 'ATTENDANCE_NOT_CLOCKED_IN');
      return tx.attendanceRecord.update({
        where: { id: openRecord.id },
        data: { clockOutAt },
        include: { branch: attendanceBranchInclude },
      });
    }, { isolationLevel: 'Serializable' });
    res.json(record);
  } catch (error) {
    if (error?.code === 'P2034' || error?.code === '40001' || error?.meta?.code === '40001' || error?.cause?.code === '40001') {
      throw new AppError(409, 'Attendance changed while saving. Refresh your attendance status and try again.', 'ATTENDANCE_STATE_CONFLICT');
    }
    throw error;
  }
}));

router.get('/attendance/staff', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const { date, start, end } = attendanceDayRange(req.query.date);
  let branchId;
  if (req.user.role === 'admin') {
    if (req.query.branchId !== undefined && typeof req.query.branchId !== 'string') throw new AppError(400, 'Branch filter is invalid.', 'ATTENDANCE_BRANCH_INVALID');
    branchId = typeof req.query.branchId === 'string' && req.query.branchId.trim() ? req.query.branchId.trim() : undefined;
    if (branchId && !await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } })) throw new AppError(404, 'Branch not found.', 'BRANCH_NOT_FOUND');
  } else {
    if (req.query.branchId !== undefined) throw new AppError(403, 'Branch owners can only view attendance for their own branch.', 'BRANCH_FORBIDDEN');
    branchId = req.user.operationalBranchId;
    if (!branchId) throw new AppError(403, 'This owner account has no active assigned branch.', 'ATTENDANCE_BRANCH_REQUIRED');
    await assertCurrentBranchOwner(req.user, branchId);
  }

  const records = await prisma.attendanceRecord.findMany({
    where: { clockInAt: { gte: start, lt: end }, ...(branchId ? { branchId } : {}) },
    include: { branch: attendanceBranchInclude, staff: attendanceStaffInclude },
    orderBy: { clockInAt: 'desc' },
    take: 2000,
  });
  res.json({ date, branchId: branchId || null, records });
}));

router.get('/staff', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
  const where = req.user.role === 'admin' ? {} : { branchId: req.user.branchId, role: { in: ['cashier','production_staff'] } };
  const users = await prisma.staffUser.findMany({ where, include: { branch: true }, orderBy: { createdAt: 'desc' }, take: 1000 });
  res.json(users.map(safeAccount));
}));

router.post('/staff', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const passwordInput = z.string().min(12).max(200).refine(value => value.trim().length > 0, 'Password must not be blank').optional();
  const schema = z.object({ fullName: z.string().trim().min(1).max(160), username: z.string().trim().min(3).max(80), email: z.string().email().nullable().optional(), role: z.enum(['manager','cashier','production_staff']), branchId: z.string().nullable().optional(), password: passwordInput, confirmPassword: z.string().optional() }).refine(v => (req.user.role === 'admin' && !v.confirmPassword) || v.password === v.confirmPassword || (!v.password && !v.confirmPassword), { path: ['confirmPassword'], message: 'Password confirmation does not match' });
  const input = schema.parse(req.body);
  if (req.user.role === 'owner') {
    await assertCurrentBranchOwner(req.user, req.user.branchId);
    if (!['cashier','production_staff'].includes(input.role)) throw new AppError(403, 'Branch owners may create cashiers and production staff only', 'FORBIDDEN');
    if (input.branchId && input.branchId !== req.user.branchId) throw new AppError(403, 'Branch access denied', 'BRANCH_FORBIDDEN');
  }
  if (await prisma.staffUser.findUnique({ where: { username: input.username }, select: { id: true } })) throw new AppError(409, 'Username already exists', 'USERNAME_TAKEN');
  const branchId = req.user.role === 'owner' ? req.user.branchId : input.branchId ?? null;
  if (['manager','owner','cashier','production_staff'].includes(input.role) && !branchId) throw new AppError(400, 'A branch assignment is required for this role', 'BRANCH_REQUIRED');
  const plainActivation = !input.password;
  const result = await prisma.$transaction(async tx => {
    const user = await tx.staffUser.create({ data: {
      fullName: input.fullName, username: input.username, email: input.email ?? null, role: input.role,
      branchId, status: plainActivation ? 'pending' : 'active',
      passwordHash: await bcrypt.hash(input.password || randomBytes(32).toString('hex'), 12),
    } });
    let token;
    if (plainActivation) token = await issueActivation(tx, user.id);
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: user.id, branchId, action: 'account.created', details: { role: user.role, activationRequired: plainActivation } } });
    return { user, token };
  }, { isolationLevel: 'Serializable' });
  res.status(201).json({ user: safeAccount(result.user), ...(result.token ? { activationUrl: activationUrl(result.token) } : {}) });
}));

router.patch('/staff/:id/admin-username', authenticate, allowRoles('admin'), wrap(async (req,res) => {
  const id = idParam.parse(req.params).id;
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const rawUsername = body.username;
  if (Object.keys(body).some(key => key !== 'username')) throw new AppError(400, 'Only the username can be changed here.', 'USERNAME_INVALID');
  if (typeof rawUsername !== 'string' || !rawUsername.trim()) throw new AppError(400, 'Username cannot be blank.', 'USERNAME_REQUIRED');
  const username = rawUsername.trim();
  if (username.length < 3) throw new AppError(400, 'Username must be at least 3 characters.', 'USERNAME_INVALID');
  if (username.length > 80) throw new AppError(400, 'Username must be 80 characters or fewer.', 'USERNAME_INVALID');

  try {
    const updated = await prisma.$transaction(async tx => {
      const target = await tx.staffUser.findUnique({ where: { id } });
      if (!target || target.role !== 'admin') throw new AppError(404, 'Super Administrator account not found.', 'STAFF_NOT_FOUND');
      const duplicate = await tx.staffUser.findFirst({
        where: { id: { not: id }, username: { equals: username, mode: 'insensitive' } },
        select: { id: true },
      });
      if (duplicate) throw new AppError(409, 'That username is already in use. Choose a different username.', 'USERNAME_TAKEN');

      const user = await tx.staffUser.update({ where: { id }, data: { username }, include: { branch: true } });
      await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: id, branchId: target.branchId, action: 'account.updated', details: { fields: ['username'] } } });
      return user;
    }, { isolationLevel: 'Serializable' });
    res.json(safeAccount(updated));
  } catch (error) {
    if (error?.code === 'P2002') throw new AppError(409, 'That username is already in use. Choose a different username.', 'USERNAME_TAKEN');
    if (['P2034', '40001'].includes(error?.code) || error?.meta?.code === '40001' || error?.cause?.code === '40001') {
      throw new AppError(409, 'The username changed while saving. Refresh the page and try again.', 'USERNAME_UPDATE_CONFLICT');
    }
    throw error;
  }
}));

router.patch('/staff/:id/admin-name', authenticate, allowRoles('admin'), wrap(async (req,res) => {
  const id = idParam.parse(req.params).id;
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const rawFullName = body.fullName;
  if (Object.keys(body).some(key => key !== 'fullName')) throw new AppError(400, 'Only the staff name can be changed here.', 'STAFF_NAME_INVALID');
  if (typeof rawFullName !== 'string' || !rawFullName.trim()) throw new AppError(400, 'Staff name cannot be blank.', 'STAFF_NAME_REQUIRED');
  const fullName = rawFullName.trim();
  if (fullName.length > 160) throw new AppError(400, 'Staff name must be 160 characters or fewer.', 'STAFF_NAME_INVALID');

  const updated = await prisma.$transaction(async tx => {
    const target = await tx.staffUser.findUnique({ where: { id } });
    if (!target || target.role !== 'admin') throw new AppError(404, 'Super Administrator account not found.', 'STAFF_NOT_FOUND');
    const user = await tx.staffUser.update({ where: { id }, data: { fullName }, include: { branch: true } });
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: id, branchId: target.branchId, action: 'account.updated', details: { fields: ['fullName'] } } });
    return user;
  });
  res.json(safeAccount(updated));
}));

router.patch('/staff/:id', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const id = idParam.parse(req.params).id;
  const passwordInput = z.string().min(12).max(200).refine(value => value.trim().length > 0, 'Password must not be blank').optional();
  const schema = z.object({ fullName: z.string().trim().min(1).max(160).optional(), username: z.string().trim().min(3).max(80).optional(), email: z.string().email().nullable().optional(), role: z.enum(['manager','cashier','production_staff']).optional(), status: z.enum(['active','inactive']).optional(), password: passwordInput, confirmPassword: z.string().optional() }).refine(v => (req.user.role === 'admin' && !v.confirmPassword) || v.password === v.confirmPassword || (!v.password && !v.confirmPassword), { path: ['confirmPassword'], message: 'Password confirmation does not match' });
  const input = schema.parse(req.body);
  const target = await prisma.staffUser.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'Staff account not found');
  if (req.user.role === 'owner') {
    await assertCurrentBranchOwner(req.user, req.user.branchId);
    if (target.branchId !== req.user.branchId || !['cashier','production_staff'].includes(target.role)) throw new AppError(404, 'Staff account not found');
    if (input.password && target.status !== 'pending') throw new AppError(403, 'Branch owners may set passwords only when activating pending staff accounts.', 'FORBIDDEN');
    if (input.role && !['cashier','production_staff'].includes(input.role)) throw new AppError(403, 'Branch owners may assign cashier or production staff roles only', 'FORBIDDEN');
    if (input.status === 'active' && target.status === 'pending' && !input.password) throw new AppError(403, 'Pending accounts must be activated using their invitation or a password.', 'FORBIDDEN');
  }
  const targetWasPending = target.status === 'pending';
  const targetWasActive = target.status === 'active';
  const { password, ...fields } = input;
  delete fields.confirmPassword;
  const data = {
    ...fields,
    ...(password && target.status === 'pending' ? { status: 'active' } : {}),
    ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {}),
  };
  const updated = await prisma.$transaction(async tx => {
    const user = await tx.staffUser.update({ where: { id }, data, include: { branch: true } });
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: id, branchId: target.branchId, action: 'account.updated', details: { fields: Object.keys(data).filter(key => key !== 'passwordHash') } } });
    if ((targetWasPending && user.status === 'active') || (targetWasActive && user.status !== 'active')) {
      await tx.accountActivationToken.updateMany({ where: { userId: id, consumedAt: null }, data: { consumedAt: new Date() } });
    }
    return user;
  });
  res.json(safeAccount(updated));
}));

router.delete('/staff/:id', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const id = idParam.parse(req.params).id;
  const target = await prisma.staffUser.findUnique({ where: { id } });
  if (!target) throw new AppError(404, 'Staff account not found');
  if (req.user.role === 'owner') {
    await assertCurrentBranchOwner(req.user, req.user.branchId);
    if (target.branchId !== req.user.branchId || !['cashier','production_staff'].includes(target.role)) throw new AppError(404, 'Staff account not found');
  }
  await prisma.$transaction(async tx => {
    await tx.staffUser.update({ where: { id }, data: { status: 'inactive' } });
    await tx.accountActivationToken.updateMany({ where: { userId: id, consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: id, branchId: target.branchId, action: 'account.deactivated' } });
  });
  res.status(204).end();
}));

router.post('/staff/:id/activation', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const id = idParam.parse(req.params).id;
  const target = await prisma.staffUser.findUnique({ where: { id } });
  if (!target || target.status !== 'pending') throw new AppError(404, 'Pending account not found');
  if (req.user.role === 'owner') {
    await assertCurrentBranchOwner(req.user, req.user.branchId);
    if (target.branchId !== req.user.branchId || !['cashier','production_staff'].includes(target.role)) throw new AppError(404, 'Pending account not found');
  }
  const token = await prisma.$transaction(async tx => {
    const value = await issueActivation(tx, id);
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: id, branchId: target.branchId, action: 'account.activation_resent' } });
    return value;
  });
  res.json({ activationUrl: activationUrl(token), expiresInHours: 48 });
}));

router.post('/staff/:id/password-reset', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const id = idParam.parse(req.params).id;
  const target = await prisma.staffUser.findUnique({ where: { id } });
  if (!target || target.status !== 'active') throw new AppError(404, 'Active account not found');
  if (req.user.role === 'owner') {
    await assertCurrentBranchOwner(req.user, req.user.branchId);
    if (target.branchId !== req.user.branchId || !['cashier','production_staff'].includes(target.role)) throw new AppError(404, 'Active account not found');
  }
  const token = await prisma.$transaction(async tx => {
    const value = await issueActivation(tx, id, 'password_reset');
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: id, branchId: target.branchId, action: 'account.password_reset_requested' } });
    return value;
  });
  res.json({ activationUrl: activationUrl(token), expiresInHours: 48 });
}));

router.post('/branches/:id/owner', authenticate, allowRoles('admin'), wrap(async (req,res) => {
  const branchId = idParam.parse(req.params).id;
  const schema = z.strictObject({ fullName: z.string().trim().min(1).max(160), username: z.string().trim().min(3).max(80), email: z.string().email().nullable().optional(), password: z.string().min(12).max(200).refine(value => value.trim().length > 0, 'Password must not be blank').optional(), confirmPassword: z.string().optional() })
    .refine(v => v.password === v.confirmPassword || (!v.password && !v.confirmPassword), { path: ['confirmPassword'], message: 'Password confirmation does not match' })
    ;
  const input = schema.parse(req.body);
  if (input.password && !devPasswordProvisioningEnabled()) throw new AppError(403, 'Manual password provisioning is disabled', 'PROVISIONING_DISABLED');
  if (devPasswordProvisioningEnabled() && !input.password) throw new AppError(400, 'A password is required while development provisioning is enabled', 'PASSWORD_REQUIRED');
  if (await prisma.staffUser.findUnique({ where: { username: input.username }, select: { id: true } })) throw new AppError(409, 'Username already exists', 'USERNAME_TAKEN');
  const result = await prisma.$transaction(async tx => {
    const branch = await tx.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new AppError(404, 'Branch not found');
    if (branch.ownerId) throw new AppError(409, 'This branch already has an owner. Existing ownership was not changed.', 'BRANCH_OWNER_EXISTS');
    let rawToken;
    const manualPassword = Boolean(input.password && devPasswordProvisioningEnabled());
    const owner = await tx.staffUser.create({ data: { fullName: input.fullName, username: input.username, email: input.email ?? null, role: 'owner', branchId, status: manualPassword ? 'active' : 'pending', passwordHash: await bcrypt.hash(input.password || randomBytes(32).toString('hex'), 12) } });
    if (!manualPassword) rawToken = await issueActivation(tx, owner.id);
    await tx.branch.update({ where: { id: branchId }, data: { ownerId: owner.id } });
    await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, targetUserId: owner.id, branchId, action: 'branch.owner_assigned', details: { passwordProvisioning: manualPassword } } });
    return { owner, rawToken };
  }, { isolationLevel: 'Serializable' });
  res.status(200).json({ owner: safeAccount(result.owner), ...(result.rawToken ? { activationUrl: activationUrl(result.rawToken) } : {}) });
}));

router.get('/dashboard/global', authenticate, allowRoles('admin'), wrap(async (_req,res) => {
  const branches = await prisma.branch.findMany({ orderBy: { name: 'asc' }, include: { owner: { select: { id: true, fullName: true, username: true, email: true, status: true } } } });
  const activeBranchIds = branches.filter(branch => branch.status === 'active').map(branch => branch.id);
  const [staffCounts, purchaseCounts, ingredients, inventoryBalances, productCounts] = await Promise.all([
    prisma.staffUser.groupBy({ by: ['branchId','status'], where: { role: { not: 'admin' } }, _count: { _all: true } }),
    prisma.purchaseOrder.groupBy({ by: ['branchId'], _count: { _all: true } }),
    prisma.ingredient.findMany({ where: { status: 'active' }, select: { id: true, name: true, branchId: true, reorderPoint: true, safetyStock: true, unit: true, status: true } }),
    prisma.branchInventoryBalance.findMany({ include: { reconciledBy: { select: { id: true, fullName: true } } } }),
    prisma.product.groupBy({ by: ['branchId'], where: { status: 'active' }, _count: { _all: true } }),
  ]);
  const countFor = (rows, branchId, statuses) => rows.filter(row => row.branchId === branchId && (!statuses || statuses.includes(row.status))).reduce((sum,row) => sum + row._count._all, 0);
  const productCountFor = branchId => productCounts.filter(row => row.branchId === null || row.branchId === branchId).reduce((sum,row) => sum + row._count._all, 0);
  const branchSummaries = branches.map(branch => {
    const branchIngredients = ingredients.filter(ingredient => !ingredient.branchId || ingredient.branchId === branch.id);
    const inventory = presentBranchInventory(branchIngredients, inventoryBalances.filter(balance => balance.branchId === branch.id));
    return {
    id: branch.id, name: branch.name, code: branch.code, status: branch.status, address: branch.address, contactNumber: branch.contactNumber,
    owner: branch.owner, staffCount: countFor(staffCounts, branch.id, ['active']),
    purchaseOrders: countFor(purchaseCounts, branch.id),
    products: productCountFor(branch.id),
    inventory,
  }; });
  const operationalTotals = summarizeActiveBranchOperations(branchSummaries);
  const inventoryTotals = summarizeInventoryWarnings(branchSummaries);
  const activeBranchIdSet = new Set(activeBranchIds);
  const activeIngredients = ingredients.filter(ingredient => !ingredient.branchId || activeBranchIdSet.has(ingredient.branchId));
  const activeProductCount = productCountFor(null) + productCounts.filter(row => row.branchId !== null && activeBranchIdSet.has(row.branchId)).reduce((sum,row) => sum + row._count._all, 0);
  const unassignedEmployees = countFor(staffCounts, null, ['active']);
  const unassignedPurchaseOrders = countFor(purchaseCounts, null);
  const otherStatusBranches = branches.filter(row => !['active','inactive'].includes(row.status)).length;
  const shiftReporting = await getDashboardShiftReporting(prisma, branches.filter(branch => branch.status === 'active'));
  res.json({ generatedAt: new Date().toISOString(), branches: branchSummaries, shiftReporting, totals: {
    branches: branches.length, registeredBranches: branches.length, activeBranches: operationalTotals.branches,
    inactiveBranches: branches.filter(row => row.status === 'inactive').length,
    assignedEmployees: operationalTotals.staffCount,
    purchaseOrders: operationalTotals.purchaseOrders,
    products: activeProductCount,
    ingredients: activeIngredients.length,
    inventory: inventoryTotals,
  }, dataQuality: {
    unassignedEmployees, unassignedPurchaseOrders, otherStatusBranches,
  } });
}));

router.get('/branches/:id/inventory', authenticate, allowRoles('admin','owner','manager','production_staff'), wrap(async (req,res) => {
  const branchId = idParam.parse(req.params).id;
  if (req.user.role === 'admin' && branchId !== req.user.operationalBranchId) throw new AppError(403, 'Operational inventory is available only for the account bakery. Use Branches to inspect read-only branch summaries.', 'BRANCH_FORBIDDEN');
  if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, branchId);
  else assertBranchRecordAccess(req.user, branchId);
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, name: true, code: true } });
  if (!branch) throw new AppError(404, 'Branch not found');
  res.json({ branch, ...(await getBranchInventorySnapshot(prisma, branchId)) });
}));

const openingStockSchema = z.object({
  idempotencyKey: z.string().uuid(),
  lines: z.array(z.object({
    ingredientId: z.string().min(1),
    quantity: z.number().nonnegative().max(9999999999.9999),
    unit: z.string().min(1),
    reorderPoint: z.number().nonnegative().max(9999999999.9999),
    safetyStock: z.number().nonnegative().max(9999999999.9999),
  })).min(1).max(1000).refine(lines => new Set(lines.map(line => line.ingredientId)).size === lines.length, 'Each ingredient may be counted only once.'),
});
router.post('/branches/:id/inventory/opening', authenticate, allowRoles('admin','owner','manager'), validate(openingStockSchema), wrap(async (req,res) => {
  const branchId = idParam.parse(req.params).id;
  applyBranchContext(req.user, { branchId }, 'inventoryCheck');
  const { idempotencyKey, lines } = req.body;
  const result = await prisma.$transaction(async tx => {
    if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, branchId, tx);
    else assertBranchRecordAccess(req.user, branchId);
    const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!branch) throw new AppError(404, 'Branch not found');
    return reconcileOpeningStock(tx, { branchId, actorId: req.user.sub, idempotencyKey, lines });
  }, { isolationLevel: 'Serializable' });
  const inventory = await getBranchInventorySnapshot(prisma, branchId);
  res.status(result.duplicate ? 200 : 201).json({ duplicate: result.duplicate, ...inventory });
}));

const branchInvestigationPageQuery = z.object({
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
  limit: z.coerce.number().int().min(1).max(20).default(20),
  kind: z.enum(['all','findings','pending']).default('all'),
});

router.get('/branches/:id/investigations/summary', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const branchId = idParam.parse(req.params).id;
  await assertCurrentBranchOwner(req.user, branchId);
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
  if (!branch) throw new AppError(404, 'Branch not found');
  res.json(await getBranchInvestigationSummary(prisma, branchId));
}));

router.get('/branches/:id/pending-imports', authenticate, allowRoles('admin','owner'), wrap(async (req,res) => {
  const branchId = idParam.parse(req.params).id;
  const query = branchInvestigationPageQuery.parse(req.query);
  await assertCurrentBranchOwner(req.user, branchId);
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
  if (!branch) throw new AppError(404, 'Branch not found');
  res.json(await getBranchPendingImports(prisma, branchId, query));
}));

router.get('/branches/:id/investigations', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const branchId = idParam.parse(req.params).id;
  const query = branchInvestigationPageQuery.parse(req.query);
  await assertCurrentBranchOwner(req.user, branchId);
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
  if (!branch) throw new AppError(404, 'Branch not found');
  res.json(await getBranchInvestigationPage(prisma, branchId, query));
}));

router.get('/branches/:id/dashboard', authenticate, allowRoles('admin','owner','manager'), wrap(async (req,res) => {
  const branchId = idParam.parse(req.params).id;
  await assertCurrentBranchOwner(req.user, branchId);
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, include: { owner: { select: { id: true, fullName: true, username: true, email: true, status: true } } } });
  if (!branch) throw new AppError(404, 'Branch not found');
  const [staff, staffCount, purchases, movements, inventory, productCount] = await Promise.all([
    prisma.staffUser.findMany({ where: { branchId }, select: { id: true, fullName: true, username: true, email: true, role: true, status: true }, orderBy: { fullName: 'asc' }, take: 500 }),
    prisma.staffUser.count({ where: { branchId, status: 'active', role: { not: 'admin' } } }),
    prisma.purchaseOrder.findMany({ where: { branchId }, include: { supplier: true, items: true }, orderBy: { orderDate: 'desc' }, take: 200 }),
    prisma.inventoryTransaction.findMany({ where: { branchId }, orderBy: { transactionDate: 'desc' }, take: 50 }),
    getBranchInventorySnapshot(prisma, branchId),
    prisma.product.count({ where: { status: 'active', OR: [{ branchId: null }, { branchId }] } }),
  ]);
  const shiftReporting = await getDashboardShiftReporting(prisma, [branch], undefined, {
    from: req.query.from ? String(req.query.from) : null,
    to: req.query.to ? String(req.query.to) : null,
    granularity: req.query.granularity ? String(req.query.granularity) : 'monthly',
  });
  res.json({ branch, staff, purchases, recentInventoryMovements: movements, inventoryBalances: inventory.items,
    inventory: { ...inventory, available: inventory.setupComplete, reason: inventory.setupComplete ? null : 'Branch inventory setup is incomplete. Record and verify physical opening ingredient balances.' },
    shiftReporting,
    totals: { staff: staffCount, activeStaff: staffCount, purchaseOrders: purchases.length, products: productCount, ingredients: inventory.items.length },
    financials: { available: false, reason: 'Manual shift reporting and cash reconciliation have not been implemented.' },
  });
}));

for (const [path, resource] of Object.entries(resources)) {
  const model = prisma[resource.model];
  router.get(`/${path}`, authenticate, allowRoles(...resource.roles), wrap(async (req,res) => {
    if (req.user.role === 'owner' && resource.model !== 'branch') await assertCurrentBranchOwner(req.user, req.user.branchId);
    const { limit = '500', skip = '0', filter: filterJson, sort = 'createdAt', direction = 'desc' } = req.query;
    let where = {};
    if (filterJson) { try { where = JSON.parse(filterJson); } catch { throw new AppError(400, 'Invalid filter'); } }
    if (resource.model === 'branch' && req.user.role === 'owner') {
      const permitted = await getAuthorizedBranches(prisma, req.user);
      where.id = { in: permitted.map(branch => branch.id) };
    } else if (resource.model === 'branch' && req.user.role !== 'admin') where.id = req.user.branchId || '__no_branch__';
    if (branchOwnedModels.has(resource.model)) where.branchId = req.user.operationalBranchId || '__no_branch__';
    if (resource.model === 'staffUser' && req.user.role !== 'admin') where.branchId = req.user.branchId || '__no_branch__';
    if (resource.model === 'saleTransaction' && req.user.role === 'cashier') where.cashierId = req.user.sub;
    where = scopeCatalogWhere(where, req.user, resource.model);
    const sortable = ['createdAt','updatedAt','transactionDate','checkDate','breakdownDate','forecastDate','plannedDate','name'];
    const sortField = sortable.includes(sort) ? sort : 'createdAt';
    const query = { where, take: Math.min(1000, Math.max(1, Number(limit))), skip: Math.max(0, Number(skip)), orderBy: { [sortField]: direction === 'asc' ? 'asc' : 'desc' } };
    if (includesFor(resource.model)) query.include = includesFor(resource.model);
    if (resource.model === 'branch') query.include = { owner: { select: { id: true, fullName: true, username: true, email: true, status: true } } };
    if (resource.model === 'ingredient' && req.user.operationalBranchId) query.include = { branchBalances: { where: { branchId: req.user.operationalBranchId } } };
    if (resource.password) query.omit = { passwordHash: true };
    const rows = await model.findMany(query);
    res.json(rows.map(row => {
      if (resource.model === 'staffUser') return safeAccount(row);
      if (resource.model === 'ingredient' && req.user.operationalBranchId) {
        const balance = row.branchBalances?.[0];
        const verified = balance?.isReconciled === true;
        return { ...row, currentStock: verified ? balance.quantity : null, reorderPoint: verified ? balance.reorderPoint : null, safetyStock: verified ? balance.safetyStock : null, branchStockAvailable: verified, branchStockReconciled: verified, branchReorderPoint: verified ? balance.reorderPoint : null, branchSafetyStock: verified ? balance.safetyStock : null, stockUpdatedAt: verified ? balance.updatedAt : null, branchBalances: undefined };
      }
      return row;
    }));
  }));
  router.get(`/${path}/:id`, authenticate, allowRoles(...resource.roles), wrap(async (req,res) => {
    if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
    const where = { id: idParam.parse(req.params).id };
    if (resource.model === 'branch' && req.user.role !== 'admin') where.id = req.user.branchId || '__no_branch__';
    if (branchOwnedModels.has(resource.model)) where.branchId = req.user.operationalBranchId || '__no_branch__';
    if (resource.model === 'staffUser' && req.user.role !== 'admin') where.branchId = req.user.branchId || '__no_branch__';
    const scopedWhere = scopeCatalogWhere(where, req.user, resource.model);
    const query = { where: scopedWhere };
    if (includesFor(resource.model)) query.include = includesFor(resource.model);
    if (resource.model === 'branch') query.include = { owner: { select: { id: true, fullName: true, username: true, email: true, status: true } } };
    if (resource.password) query.omit = { passwordHash: true };
    const record = await model.findFirst(query);
    if (!record) throw new AppError(404, 'Record not found');
    if (resource.model === 'saleTransaction' && req.user.role === 'cashier' && record.cashierId !== req.user.sub) throw new AppError(404, 'Record not found');
    if (resource.model === 'ingredient' && req.user.operationalBranchId) {
      const balance = await prisma.branchInventoryBalance.findUnique({ where: { branchId_ingredientId: { branchId: req.user.operationalBranchId, ingredientId: record.id } } });
      const verified = balance?.isReconciled === true;
      return res.json({ ...record, currentStock: verified ? balance.quantity : null, reorderPoint: verified ? balance.reorderPoint : null, safetyStock: verified ? balance.safetyStock : null, branchStockAvailable: verified, branchStockReconciled: verified, branchReorderPoint: verified ? balance.reorderPoint : null, branchSafetyStock: verified ? balance.safetyStock : null, stockUpdatedAt: verified ? balance.updatedAt : null });
    }
    res.json(record);
  }));
  if (!resource.readOnly) {
    router.post(`/${path}`, authenticate, allowRoles(...(resource.writeRoles || resource.roles)), wrap(async (req,res) => {
      if (resource.password && (typeof req.body.password !== 'string' || req.body.password.length < 12)) throw new AppError(400, 'Staff passwords must be at least 12 characters');
      let body = cleanPayload(req.body, resource);
      if (resource.model === 'product') body = normalizeProductCreateData(body);
      if (resource.model === 'inventoryTransaction' && body.transactionType === 'opening') throw new AppError(400, 'Opening stock must be recorded through the branch inventory setup workflow.');
      if (resource.model === 'branch') {
        const parsed = branchCreateInput.safeParse(req.body);
        if (!parsed.success) throw new AppError(400, 'Branch name and code are required. Check the branch details.', 'BRANCH_VALIDATION_ERROR');
        body = { ...parsed.data, createdById: req.user.sub };
      }
      applyBranchContext(req.user, body, resource.model);
      if (resource.model === 'recipe' && !req.user.branchId) throw new AppError(403, 'Select a permitted branch before managing bakery recipes.', 'BRANCH_CONTEXT_REQUIRED');
      if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
      await assertRelatedBranchItems(prisma, resource.model, body, req.user.branchId || body.branchId);
      const data = resource.model === 'recipe' && body.ingredients ? (({ ingredients, ...rest }) => ({ ...rest, ingredients: { create: ingredients.map(({ ingredientNameSnapshot, ...line }) => line) } }))(body) : body;
      if (['product','ingredient'].includes(resource.model) && req.user.role !== 'admin' && !body.branchId) throw new AppError(403, 'Shared catalog records can only be managed by administrators', 'FORBIDDEN');
      if (req.user.role === 'owner' && !['purchaseOrder','inventoryCheck','inventoryBreakdown','product','ingredient'].includes(resource.model)) throw new AppError(403, 'Permission denied', 'FORBIDDEN');
      if (resource.model === 'staffUser' && !data.passwordHash) throw new AppError(400, 'Password is required for new staff');
      const created = resource.model === 'branch'
        ? await serializableBranchChange(async tx => {
          await assertBranchNameAvailable(tx, data.name);
          const branch = await tx.branch.create({ data });
          await tx.accountAuditEvent.create({ data: { actorId: req.user.sub, branchId: branch.id, action: 'branch.created' } });
          return branch;
        })
        : resource.model === 'ingredient'
          ? await prisma.$transaction(tx => createResourceRecord(tx, resource.model, data, req.user.sub), { isolationLevel: 'Serializable' })
          : await model.create({ data });
      res.status(201).json(created);
    }));
    router.post(`/${path}/bulk`, authenticate, allowRoles(...(resource.writeRoles || resource.roles)), wrap(async (req,res) => {
      if (!Array.isArray(req.body) || req.body.length < 1 || req.body.length > 1000) throw new AppError(400, 'Expected 1 to 1000 records');
      if (resource.model === 'inventoryCheck') {
        if (req.user.role === 'admin' && !req.user.branchId) throw new AppError(403, 'Select a permitted branch before performing bakery operations.', 'BRANCH_CONTEXT_REQUIRED');
        let result;
        try {
          result = await prisma.$transaction(tx => createDailyChecks(tx, req.user, req.body, assertCurrentBranchOwner), { isolationLevel: 'Serializable' });
        } catch (error) {
          if (['P2002','P2034'].includes(error?.code)) {
            try {
              result = await prisma.$transaction(tx => createDailyChecks(tx, req.user, req.body, assertCurrentBranchOwner), { isolationLevel: 'Serializable' });
            } catch (retryError) {
              if (retryError instanceof AppError) throw retryError;
              throw new AppError(409, 'A daily check for this ingredient and date was submitted concurrently. Refresh the page.', 'DAILY_CHECK_EXISTS');
            }
          } else throw error;
        }
        return res.status(result.duplicate ? 200 : 201).json(result.records);
      }
      const records = await prisma.$transaction(async tx => {
        const created = [];
        for (const raw of req.body) {
          let data = cleanPayload(raw, resource);
          if (resource.model === 'branch') {
            const parsed = branchCreateInput.safeParse(raw);
            if (!parsed.success) throw new AppError(400, 'Branch name and code are required. Check the branch details.', 'BRANCH_VALIDATION_ERROR');
            data = { ...parsed.data, createdById: req.user.sub };
            await assertBranchNameAvailable(tx, data.name);
          }
          applyBranchContext(req.user, data, resource.model);
          if (resource.model === 'recipe' && !req.user.branchId) throw new AppError(403, 'Select a permitted branch before managing bakery recipes.', 'BRANCH_CONTEXT_REQUIRED');
          if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId, tx);
          await assertRelatedBranchItems(tx, resource.model, data, req.user.branchId || data.branchId);
          if (['product','ingredient'].includes(resource.model) && req.user.role !== 'admin' && !data.branchId) throw new AppError(403, 'Shared catalog records can only be managed by administrators', 'FORBIDDEN');
          if (req.user.role === 'owner' && !['purchaseOrder','inventoryCheck','inventoryBreakdown','product','ingredient'].includes(resource.model)) throw new AppError(403, 'Permission denied', 'FORBIDDEN');
          if (resource.model === 'inventoryTransaction') {
            if (data.transactionType === 'opening') throw new AppError(400, 'Opening stock must be recorded through the branch inventory setup workflow.');
            created.push(await postInventoryTransaction(tx, { ...data, itemName: undefined, createdById: req.user.sub }));
            continue;
          }
          if (resource.model === 'recipe' && data.ingredients) {
            data.ingredients = { create: data.ingredients.map(({ ingredientNameSnapshot, ...line }) => line) };
          }
          if (resource.password && !data.passwordHash) throw new AppError(400, 'Password is required for new staff');
          created.push(await createResourceRecord(tx, resource.model, data, req.user.sub));
        }
        return created;
      }, { isolationLevel: 'Serializable' });
      res.status(201).json(records);
    }));
    router.patch(`/${path}/bulk`, authenticate, allowRoles(...(resource.writeRoles || resource.roles)), wrap(async (req,res) => {
      if (resource.model !== 'inventoryBreakdown' || !Array.isArray(req.body) || req.body.length > 1000) throw new AppError(400, 'Bulk update is supported for inventory breakdowns only');
      if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
      const updated = await prisma.$transaction(async tx => Promise.all(req.body.map(raw => {
        const id = raw.id; const data = cleanPayload(raw, resource);
        if (!id) throw new AppError(400, 'Each update requires an id');
        if (req.user.role === 'admin') {
          applyBranchContext(req.user, data, resource.model);
          delete data.branchId;
          return tx.inventoryBreakdown.updateMany({ where: { id, branchId: req.user.branchId }, data }).then(result => {
            if (!result.count) throw new AppError(404, 'Record not found');
            return tx.inventoryBreakdown.findUnique({ where: { id } });
          });
        } else {
          if (data.branchId && data.branchId !== req.user.branchId) throw new AppError(403, 'Branch access denied');
          delete data.branchId;
          return tx.inventoryBreakdown.updateMany({ where: { id, branchId: req.user.branchId }, data }).then(result => {
            if (!result.count) throw new AppError(404, 'Record not found');
            return tx.inventoryBreakdown.findUnique({ where: { id } });
          });
        }
        return tx.inventoryBreakdown.update({ where: { id }, data });
      })), { isolationLevel: 'Serializable' });
      res.json(updated);
    }));
    router.delete(`/${path}/bulk`, authenticate, allowRoles(...(resource.writeRoles || resource.roles)), wrap(async (req,res) => {
      if (resource.model !== 'inventoryBreakdown') throw new AppError(409, 'Bulk deletion is not supported for this record type');
      if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
      let where = {}; try { where = req.query.filter ? JSON.parse(req.query.filter) : {}; } catch { throw new AppError(400, 'Invalid filter'); }
      if (req.user.role === 'admin') {
        applyBranchContext(req.user, where, resource.model);
        where.branchId = req.user.branchId;
      } else where.branchId = req.user.branchId;
      const result = await prisma.inventoryBreakdown.deleteMany({ where });
      res.json({ deleted: result.count });
    }));
    router.patch(`/${path}/:id`, authenticate, allowRoles(...(resource.writeRoles || resource.roles)), wrap(async (req,res) => {
      if (resource.password && req.body.password && req.body.password.length < 12) throw new AppError(400, 'Staff passwords must be at least 12 characters');
      const params = idParam.parse(req.params);
      if (resource.model === 'branch') {
        const parsed = branchUpdateInput.safeParse(req.body);
        if (!parsed.success) throw new AppError(400, 'Branch name must not be blank and branch details must be valid.', 'BRANCH_VALIDATION_ERROR');
        const updated = await serializableBranchChange(async tx => {
          const current = await tx.branch.findUnique({ where: { id: params.id }, select: { id: true } });
          if (!current) throw new AppError(404, 'Branch not found', 'BRANCH_NOT_FOUND');
          if (parsed.data.name !== undefined) await assertBranchNameAvailable(tx, parsed.data.name, current.id);
          return tx.branch.update({ where: { id: current.id }, data: parsed.data, include: { owner: { select: { id: true, fullName: true, username: true, email: true, status: true } } } });
        });
        return res.json(updated);
      }
      const data = cleanPayload(req.body, resource);
      if (resource.model === 'ingredient' && Object.hasOwn(data, 'currentStock')) throw new AppError(409, 'Ingredient stock must be changed through the authorized branch inventory workflow.', 'USE_BRANCH_INVENTORY');
      if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
      if (req.user.role === 'admin') {
        applyBranchContext(req.user, data, resource.model);
        if (branchScopedModels.has(resource.model)) {
          const owned = await model.findFirst({ where: { id: params.id, branchId: req.user.branchId } });
          if (!owned) throw new AppError(404, 'Record not found');
          delete data.branchId;
        }
        if (resource.model === 'recipe') {
          if (!req.user.branchId) throw new AppError(403, 'Select a permitted branch before managing bakery recipes.', 'BRANCH_CONTEXT_REQUIRED');
          const owned = await model.findFirst({ where: { id: params.id, product: { branchId: req.user.branchId } } });
          if (!owned) throw new AppError(404, 'Record not found');
        }
      } else if (branchScopedModels.has(resource.model)) {
        if (data.branchId && data.branchId !== req.user.branchId) throw new AppError(403, 'Branch access denied', 'BRANCH_FORBIDDEN');
        const owned = await model.findFirst({ where: { id: params.id, branchId: req.user.branchId } });
        if (!owned) throw new AppError(404, 'Record not found');
        delete data.branchId;
      }
      await assertRelatedBranchItems(prisma, resource.model, data, req.user.role === 'admin' ? (data.branchId || req.user.branchId) : req.user.branchId);
      if (['product','ingredient'].includes(resource.model) && req.user.role !== 'admin' && !req.user.branchId) throw new AppError(403, 'Shared catalog records can only be modified by administrators', 'FORBIDDEN');
      if (req.user.role === 'owner' && !['purchaseOrder','inventoryCheck','inventoryBreakdown','product','ingredient'].includes(resource.model)) throw new AppError(403, 'Permission denied', 'FORBIDDEN');
      if (resource.model === 'staffUser' && !data.passwordHash) delete data.passwordHash;
      if (resource.model === 'recipe' && Array.isArray(data.ingredients)) {
        const { ingredients, ...fields } = data;
        const updated = await prisma.$transaction(async tx => {
          await tx.recipe.update({ where: { id: params.id }, data: fields });
          await tx.recipeIngredient.deleteMany({ where: { recipeId: params.id } });
          for (const line of ingredients) {
            const { ingredientNameSnapshot, ...ingredientData } = line;
            await tx.recipeIngredient.create({ data: { ...ingredientData, recipeId: params.id } });
          }
          return tx.recipe.findUnique({ where: { id: params.id }, include: includesFor('recipe') });
        }, { isolationLevel: 'Serializable' });
        return res.json(updated);
      }
      if (resource.model === 'purchaseOrder' && Array.isArray(data.items)) {
        const { items, ...fields } = data;
        const updated = await prisma.$transaction(async tx => {
          await tx.purchaseOrder.update({ where: { id: params.id }, data: fields });
          await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: params.id } });
          for (const item of items) await tx.purchaseOrderItem.create({ data: { ...item, purchaseOrderId: params.id } });
          return tx.purchaseOrder.findUnique({ where: { id: params.id }, include: includesFor('purchaseOrder') });
        }, { isolationLevel: 'Serializable' });
        return res.json(updated);
      }
      res.json(await model.update({ where: { id: params.id }, data, ...(resource.password ? { omit: { passwordHash: true } } : {}) }));
    }));
    router.delete(`/${path}/:id`, authenticate, allowRoles(...(resource.writeRoles || ['admin','manager'])), wrap(async (req,res) => {
      const id = idParam.parse(req.params).id;
      const data = resource.model === 'recipe' ? { isActive: false }
        : resource.model === 'purchaseOrder' ? { status: 'cancelled' }
        : ['branch','product','ingredient','supplier','staffUser'].includes(resource.model) ? { status: 'inactive' }
        : null;
      if (!data) throw new AppError(409, 'Historical records cannot be deleted');
      if (branchScopedModels.has(resource.model)) {
        if (!req.user.branchId) throw new AppError(403, 'Select a permitted branch before performing bakery operations.', 'BRANCH_CONTEXT_REQUIRED');
        const owned = await model.findFirst({ where: { id, branchId: req.user.branchId } });
        if (!owned) throw new AppError(404, 'Record not found');
      } else if (req.user.role === 'admin' && resource.model === 'recipe') {
        if (!req.user.branchId) throw new AppError(403, 'Select a permitted branch before managing bakery recipes.', 'BRANCH_CONTEXT_REQUIRED');
        const owned = await model.findFirst({ where: { id, product: { branchId: req.user.branchId } } });
        if (!owned) throw new AppError(404, 'Record not found');
      } else if (req.user.role !== 'admin' && resource.model === 'purchaseOrder') {
        const owned = await model.findFirst({ where: { id, branchId: req.user.branchId } });
        if (!owned) throw new AppError(404, 'Record not found');
      }
      if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
      if (req.user.role !== 'admin' && ['product','ingredient'].includes(resource.model)) {
        const owned = await model.findFirst({ where: { id, branchId: req.user.branchId } });
        if (!owned) throw new AppError(404, 'Record not found');
      }
      if (req.user.role === 'owner' && !['purchaseOrder','product','ingredient'].includes(resource.model)) throw new AppError(403, 'Permission denied', 'FORBIDDEN');
      await model.update({ where: { id }, data });
      res.status(204).end();
    }));
  }
}

router.post('/sales', authenticate, allowRoles('admin','manager','owner','cashier'), validate(z.object({ branchId: z.string().nullable().optional(), items: z.array(z.object({ productId: z.string(), quantity: positive })), paymentMethod: z.enum(['cash','gcash','maya','card','bank_transfer','store_credit']), discountType: z.enum(['none','senior','pwd','promotional','loyalty']).optional(), promoDiscount: z.number().min(0).max(100).optional(), amountTendered: z.number().nonnegative().optional(), idempotencyKey: z.string().optional(), transactionNumber: z.string().optional() })), wrap(async (req,res) => res.status(201).json(await createSale(req.body, req.user))));
router.post('/inventory-transactions', authenticate, allowRoles('admin','manager','owner'), validate(z.object({ itemType: z.enum(['product','ingredient']), itemId: z.string(), transactionType: z.enum(['sale','production_in','production_out','purchase_receipt','adjustment','adjustment_out','transfer_in','transfer_out','waste']), quantity: positive, branchId: z.string().optional(), unit: z.string().optional(), unitCost: z.number().nonnegative().optional(), referenceId: z.string().optional(), referenceType: z.string().optional(), notes: z.string().optional(), idempotencyKey: z.string().uuid(), transactionDate: z.string().optional() })), wrap(async (req,res) => {
  if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
  applyBranchContext(req.user, req.body, 'inventoryTransaction');
  const input = { ...req.body, branchId: req.user.branchId || req.body.branchId };
  res.status(201).json(await createInventoryTransaction(input, req.user));
}));
router.post('/inventory-transactions/bulk', authenticate, allowRoles('admin','manager','owner'), wrap(async (req,res) => {
  if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
  if (!Array.isArray(req.body) || req.body.length < 1 || req.body.length > 1000) throw new AppError(400, 'Expected 1 to 1000 records');
  const keys = req.body.map(row => row?.idempotencyKey);
  if (keys.some(key => typeof key !== 'string' || !z.string().uuid().safeParse(key).success) || new Set(keys).size !== keys.length) throw new AppError(400, 'Each inventory transaction requires a unique idempotency key.');
  const records = await prisma.$transaction(async tx => Promise.all(req.body.map(row => {
    applyBranchContext(req.user, row, 'inventoryTransaction');
    if (row.transactionType === 'opening') throw new AppError(400, 'Opening stock must be recorded through the branch inventory setup workflow.');
    return postInventoryTransaction(tx, { ...row, branchId: req.user.branchId || row.branchId, createdById: req.user.sub });
  })), { isolationLevel: 'Serializable' });
  res.status(201).json(records);
}));
router.put('/inventory-breakdowns/replace', authenticate, allowRoles('admin','manager','owner'), wrap(async (req,res) => {
  if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
  const { filter, records } = req.body || {};
  if (!filter || !Array.isArray(records) || records.length > 1000) throw new AppError(400, 'Filter and at most 1000 records are required');
  const where = {};
  if (filter.breakdownDate) where.breakdownDate = new Date(filter.breakdownDate);
  if (filter.shift) where.shift = filter.shift;
  if (filter.branchId) where.branchId = filter.branchId;
  else where.branchId = null;
  applyBranchContext(req.user, where, 'inventoryBreakdown');
  const saved = await prisma.$transaction(async tx => {
    await tx.inventoryBreakdown.deleteMany({ where });
    return Promise.all(records.map(row => {
      const data = cleanPayload(row, resources['inventory-breakdowns']);
      applyBranchContext(req.user, data, 'inventoryBreakdown');
      return tx.inventoryBreakdown.create({ data });
    }));
  }, { isolationLevel: 'Serializable' });
  res.json(saved);
}));
router.post('/purchase-orders/:id/receive', authenticate, allowRoles('admin','manager','owner'), wrap(async (req,res) => res.json(await receivePurchaseOrder(idParam.parse(req.params).id, req.user))));
router.get('/settings', authenticate, allowRoles('admin'), wrap(async (_req,res) => res.json(await prisma.appSetting.findFirst({ orderBy: { createdAt: 'desc' } }))));
const settingSchema = z.object({
  companyName: z.string().optional(), address: z.string().nullable().optional(), contactNumber: z.string().nullable().optional(),
  email: z.string().nullable().optional(), tin: z.string().nullable().optional(), currency: z.string().optional(),
  currencySymbol: z.string().optional(), taxRate: z.number().min(0).max(100).optional(), receiptFooter: z.string().nullable().optional(),
  defaultBranchId: z.string().nullable().optional(), defaultBranchName: z.string().nullable().optional(),
  lowStockThreshold: z.number().nonnegative().optional(), defaultReorderPoint: z.number().nonnegative().optional(),
  defaultSafetyStock: z.number().nonnegative().optional(), lowStockAlerts: z.boolean().optional(),
});
router.put('/settings', authenticate, allowRoles('admin'), validate(settingSchema), wrap(async (req,res) => {
  const last = await prisma.appSetting.findFirst({ orderBy: { createdAt: 'desc' } });
  res.json(last ? await prisma.appSetting.update({ where: { id: last.id }, data: req.body }) : await prisma.appSetting.create({ data: req.body }));
}));
router.get('/dashboard', authenticate, allowRoles('admin','manager','owner'), wrap(async (req,res) => {
  if (req.user.role === 'owner') await assertCurrentBranchOwner(req.user, req.user.branchId);
  const branchFilter = req.user.role === 'admin' ? {} : { branchId: req.user.branchId || '__no_branch__' };
  const [products, purchaseOrders, sales, branches] = await Promise.all([
    prisma.product.count({ where: { status: 'active', ...(req.user.role === 'admin' ? {} : { OR: [{ branchId: null }, { branchId: req.user.branchId }] }) } }),
    prisma.purchaseOrder.count({ where: branchFilter }),
    prisma.saleTransaction.aggregate({ where: { ...branchFilter, transactionDate: { gte: new Date(new Date().setHours(0,0,0,0)) } }, _sum: { totalAmount: true }, _count: true }),
    prisma.branch.findMany({ where: req.user.role === 'admin' ? { status: 'active' } : { id: req.user.branchId }, select: { id: true } }),
  ]);
  const branchInventories = await Promise.all(branches.map(branch => getBranchInventorySnapshot(prisma, branch.id)));
  const inventoryItems = branchInventories.flatMap(inventory => inventory.items.filter(item => item.status === 'active'));
  const lowStock = inventoryItems.filter(item => item.stockStatus === 'low_stock' || item.stockStatus === 'out_of_stock');
  res.json({ products, ingredients: inventoryItems, lowStock, inventory: { total: inventoryItems.length, unverified: inventoryItems.filter(item => !item.isReconciled).length, lowStock: lowStock.filter(item => item.stockStatus === 'low_stock').length, outOfStock: lowStock.filter(item => item.stockStatus === 'out_of_stock').length }, purchaseOrders, todaySales: sales._sum.totalAmount || 0, todayTransactions: sales._count });
}));
router.post('/forecasts/generate', authenticate, allowRoles('admin','manager'), wrap(async (_req,res) => {
  throw new AppError(501, 'Forecast generation requires a configured model/provider. Use recorded forecasts or connect a provider through the AI integration boundary.');
}));
router.post('/mrp/generate', authenticate, allowRoles('admin','manager'), wrap(async (_req,res) => {
  throw new AppError(501, 'AI MRP recommendations require a configured model/provider.');
}));
router.use(forecastingRouter);
router.use(shiftReportRouter);
