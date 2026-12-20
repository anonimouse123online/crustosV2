import test from 'node:test';
import assert from 'node:assert/strict';
import { getDashboardShiftReporting } from '../shift-report-routes.js';
import { summarizeDashboardShiftReports } from './shift-report-dashboard.js';

const productLine = ({ productId, name, category, quantity, sales, costPrice = null }) => ({
  productId,
  productNameSnapshot: name,
  quantitySold: quantity,
  lineTotal: sales,
  product: { name, category, costPrice },
});

test('dashboard totals include saved morning, night, and imported draft reports before confirmation', () => {
  const reports = [
    {
      id: 'morning-1', branchId: 'branch-1', shiftType: 'morning', status: 'submitted',
      reportedSalesTotal: '100.00', cashSales: '100.00', expenses: [{ amount: '10.00' }],
      productSales: [productLine({ productId: 'bread', name: 'Bread', category: 'Bread', quantity: 5, sales: '100.00', costPrice: '12.00' })],
    },
    {
      id: 'night-1', branchId: 'branch-1', shiftType: 'night', status: 'approved',
      reportedSalesTotal: '40.00', gcashSales: '40.00', expenses: [{ amount: '5.00' }],
      productSales: [productLine({ productId: 'cake', name: 'Cake', category: 'Cakes', quantity: 2, sales: '40.00', costPrice: '15.00' })],
    },
    {
      id: 'import-draft-1', branchId: 'branch-1', importJobId: 'job-1', shiftType: 'night', status: 'draft',
      reportedSalesTotal: '0.00', expenses: [{ amount: '2.00' }],
      // Only rows linked to persisted report product lines are summarized. Invalid,
      // unmapped, and excluded source rows remain in the import job payload.
      productSales: [productLine({ productId: 'bread', name: 'Bread', category: 'Bread', quantity: 1, sales: '25.00' })],
    },
  ];

  const summary = summarizeDashboardShiftReports(reports);
  assert.equal(summary.financials.recordedSales, '165.00');
  assert.equal(summary.financials.confirmedSales, '40.00');
  assert.equal(summary.financials.provisionalSales, '125.00');
  assert.equal(summary.financials.morningSales, '100.00');
  assert.equal(summary.financials.nightSales, '65.00');
  assert.equal(summary.financials.morningReportCount, 1);
  assert.equal(summary.financials.nightReportCount, 2);
  assert.equal(summary.financials.recordedExpenses, '17.00');
  assert.equal(summary.financials.salesLessRecordedExpenses, '148.00');
  assert.equal(summary.productsSold, 8);
  assert.equal(summary.financials.paymentMethodsAvailable, true);
  assert.equal(summary.financials.paymentMethodTotals.cash, '100.00');
  assert.equal(summary.categorySales.find(row => row.category === 'Bread').sales, '125.00');
  assert.equal(summary.categorySales.find(row => row.category === 'Cakes').sales, '40.00');
  assert.equal(summary.financials.grossMarginAvailable, false);
  assert.equal(summary.financials.grossMargin, null);
});

test('confirmation does not double-count an imported report and edits are reflected in recalculation', () => {
  const importedDraft = {
    id: 'import-draft-1', branchId: 'branch-1', importJobId: 'job-1', shiftType: 'morning', status: 'draft',
    reportedSalesTotal: '0.00', expenses: [],
    productSales: [productLine({ productId: 'bread', name: 'Bread', category: 'Bread', quantity: 2, sales: '50.00', costPrice: '15.00' })],
  };
  const beforeConfirm = summarizeDashboardShiftReports([importedDraft]);
  const afterConfirm = summarizeDashboardShiftReports([{ ...importedDraft, status: 'approved' }]);
  assert.equal(beforeConfirm.financials.recordedSales, '50.00');
  assert.equal(afterConfirm.financials.recordedSales, '50.00');
  assert.equal(afterConfirm.financials.provisionalSales, '0.00');
  assert.equal(afterConfirm.financials.grossMargin, '20.00');

  const corrected = {
    ...importedDraft,
    productSales: [productLine({ productId: 'bread', name: 'Bread', category: 'Bread', quantity: 3, sales: '75.00', costPrice: '15.00' })],
  };
  assert.equal(summarizeDashboardShiftReports([corrected]).financials.recordedSales, '75.00');
});

test('rejected reports are excluded from recorded dashboard figures', () => {
  const summary = summarizeDashboardShiftReports([{
    shiftType: 'morning', status: 'rejected', reportedSalesTotal: '999.00',
    expenses: [{ amount: '10.00' }], productSales: [],
  }]);
  assert.equal(summary.financials.recordedSales, '0.00');
  assert.equal(summary.financials.recordedExpenses, '0.00');
  assert.equal(summary.financials.reportCount, 0);
  assert.equal(summary.financials.grossMarginAvailable, false);
});

test('draft, submitted, under-review, and confirmed statuses all retain saved amounts', () => {
  for (const status of ['draft', 'submitted', 'under_review', 'approved']) {
    const summary = summarizeDashboardShiftReports([{
      shiftType: 'morning', status, reportedSalesTotal: '10.00', expenses: [], productSales: [],
    }]);
    assert.equal(summary.financials.recordedSales, '10.00', `${status} sales remain visible`);
    assert.equal(summary.financials.provisionalSales, status === 'approved' ? '0.00' : '10.00');
  }
});

test('dashboard API returns provisional and older imported data without schedules, scoped to its branches', async () => {
  const date = '2026-11-13';
  const businessDate = new Date(`${date}T00:00:00.000Z`);
  const historicalDate = new Date('2026-07-29T00:00:00.000Z');
  const report = {
    id: 'draft-imported-morning', branchId: 'branch-1', businessDate, shiftType: 'morning', status: 'draft',
    importJobId: 'job-1', reportedSalesTotal: '0.00', cashSales: '0.00', gcashSales: '0.00', mayaSales: '0.00',
    cardSales: '0.00', bankTransferSales: '0.00', otherNonCashSales: '0.00', cashVariance: null,
    branch: { id: 'branch-1', name: 'Test Bakery' }, expenses: [{ amount: '3.00' }],
    productSales: [productLine({ productId: 'bread', name: 'Bread', category: 'Bread', quantity: 2, sales: '50.00' })],
  };
  const historicalReport = { ...report, id: 'older-import-draft', businessDate: historicalDate };
  const queries = [];
  const db = { shiftReport: { findMany: async query => {
    queries.push(query);
    if (query.where.importJobId) return [historicalReport];
    if (query.where.businessDate?.gte) return [{
      branchId: report.branchId, businessDate, shiftType: report.shiftType, status: report.status,
      importJobId: report.importJobId, reportedSalesTotal: report.reportedSalesTotal,
      productSales: report.productSales.map(({ lineTotal }) => ({ lineTotal })),
    }];
    return [report];
  } } };
  const branch = { id: 'branch-1', name: 'Test Bakery', status: 'active', morningShiftEnabled: true, nightShiftEnabled: true, shiftReportingStartDate: null };

  const result = await getDashboardShiftReporting(db, [branch], date);
  assert.equal(queries.length, 3);
  assert.ok(queries.every(query => query.where.branchId.in.length === 1 && query.where.branchId.in[0] === 'branch-1'));
  assert.equal(result.reporting.complete, false);
  assert.equal(result.reporting.scheduleConfigured, false);
  assert.equal(result.financials.available, true);
  assert.equal(result.financials.recordedSales, '50.00');
  assert.equal(result.financials.provisionalSales, '50.00');
  assert.equal(result.financials.recordedExpenses, '3.00');
  assert.equal(result.productSales[0].productName, 'Bread');
  assert.equal(result.weeklySalesTrend.find(point => point.businessDate === date).recordedSales, '50.00');
  assert.equal(result.historicalImports.financials.recordedSales, '50.00');
  assert.equal(result.historicalImports.financials.provisionalSales, '50.00');
  assert.equal(result.historicalImports.businessDateFrom, '2026-07-29');
});

test('selected dashboard ranges include older persisted imports and group them at the chosen interval', async () => {
  const today = new Date('2026-11-13T00:00:00.000Z');
  const historicalDate = new Date('2026-07-29T00:00:00.000Z');
  const makeReport = (id, businessDate, importJobId = null) => ({
    id, branchId: 'branch-1', businessDate, shiftType: 'morning', status: 'draft', importJobId,
    reportedSalesTotal: '0.00', cashSales: '0.00', gcashSales: '0.00', mayaSales: '0.00',
    cardSales: '0.00', bankTransferSales: '0.00', otherNonCashSales: '0.00', cashVariance: null,
    branch: { id: 'branch-1', name: 'Test Bakery' }, expenses: [{ amount: '3.00' }],
    productSales: [productLine({ productId: 'bread', name: 'Bread', category: 'Bread', quantity: 2, sales: '50.00' })],
  });
  const currentReport = makeReport('current', today, 'job-current');
  const olderImport = makeReport('older-import', historicalDate, 'job-older');
  const queries = [];
  const db = { shiftReport: { findMany: async query => {
    queries.push(query);
    if (query.where.importJobId) return [olderImport];
    if (query.where.status) return [olderImport];
    if (query.where.businessDate?.gte) return [{
      branchId: currentReport.branchId, businessDate: today, shiftType: currentReport.shiftType,
      status: currentReport.status, importJobId: currentReport.importJobId,
      reportedSalesTotal: currentReport.reportedSalesTotal,
      productSales: currentReport.productSales.map(({ lineTotal }) => ({ lineTotal })),
    }];
    return [currentReport];
  } } };
  const branch = { id: 'branch-1', name: 'Test Bakery', status: 'active', morningShiftEnabled: true, nightShiftEnabled: true, shiftReportingStartDate: null };
  const result = await getDashboardShiftReporting(db, [branch], '2026-11-13', { from: '2026-07-01', to: '2026-07-31', granularity: 'monthly' });

  assert.equal(queries.length, 3, 'branch dashboard skips the unused all-history imported-report query');
  assert.equal(queries.some(query => query.where.importJobId), false);
  assert.equal(result.historicalImports, undefined, 'Global Dashboard historical-import section remains exclusive to its unfiltered query');
  const periodQuery = queries.at(-1);
  assert.equal(periodQuery.where.businessDate.gte.toISOString().slice(0, 10), '2026-07-01');
  assert.equal(periodQuery.where.businessDate.lte.toISOString().slice(0, 10), '2026-07-31');
  assert.equal(result.periodReporting.financials.recordedSales, '50.00');
  assert.equal(result.periodReporting.financials.provisionalSales, '50.00');
  assert.equal(result.periodReporting.financials.morningReportCount, 1);
  assert.equal(result.periodReporting.financials.nightReportCount, 0);
  assert.equal(result.periodReporting.importedReports.financials.recordedSales, '50.00');
  assert.deepEqual(result.periodReporting.salesTrend.map(point => [point.businessDate, point.recordedSales]), [['2026-07-01', '50.00']]);
});
