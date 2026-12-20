import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeApprovedReports, buildForecasts, calculateBudget, latestApprovedReports, manilaBusinessDate, normalizeUnit } from './forecasting.js';
import { multiplyScaledToCents, toScaledInteger } from './planning-math.js';

const report = ({ id, status = 'approved', quantity, total, approvedAt, revision = 1, shiftType = 'morning' }) => ({
  id,
  status,
  businessDate: new Date('2026-11-05T00:00:00.000Z'),
  shiftType,
  approvedAt: new Date(approvedAt),
  revision,
  reportedSalesTotal: total,
  expenses: [],
  productSales: [{ productId: 'pandesal', productNameSnapshot: 'Pandesal', quantitySold: quantity, unitPrice: '10.00', lineTotal: total }],
});

test('forecasting uses the newest approved report per business date and shift and ignores drafts', () => {
  const reports = [
    report({ id: 'first', quantity: 5, total: '50.00', approvedAt: '2026-11-05T02:00:00.000Z' }),
    report({ id: 'latest', quantity: 12, total: '120.00', approvedAt: '2026-11-05T03:00:00.000Z', revision: 2 }),
    report({ id: 'draft', status: 'draft', quantity: 999, total: '9990.00', approvedAt: '2026-11-05T04:00:00.000Z' }),
  ];
  assert.deepEqual(latestApprovedReports(reports).map(item => item.id), ['latest']);
  const products = [{ id: 'pandesal', name: 'Pandesal', unit: 'piece' }];
  const forecasts = buildForecasts({ products, reports, horizonDays: 1, asOf: new Date('2026-11-05T16:00:00.000Z') });
  const morning = forecasts.find(item => item.shiftType === 'morning');
  assert.equal(morning.forecastQty, 12);
  assert.equal(morning.estimatedRevenue, 120);
  assert.equal(forecasts.find(item => item.shiftType === 'night').forecastQty, null);
  const analysis = analyzeApprovedReports(reports);
  assert.equal(analysis.approvedReportCount, 1);
  assert.equal(analysis.shiftTotals.morning.revenue, 120);
});

test('self-confirmed reports remain eligible through the existing approved status', () => {
  const confirmed = { ...report({ id: 'self-confirmed', quantity: 6, total: '60.00', approvedAt: '2026-11-05T03:00:00.000Z' }), selfConfirmed: true };
  const analysis = analyzeApprovedReports([confirmed]);
  assert.equal(analysis.approvedReportCount, 1);
  assert.equal(analysis.products[0].quantity, 6);
  assert.equal(analysis.revenueSource, 'approved_shift_reports_only');
});

test('business dates are calculated in Asia/Manila', () => {
  assert.equal(manilaBusinessDate(new Date('2026-11-05T16:00:00.000Z')), '2026-11-06');
});

test('purchase planning arithmetic follows four-decimal quantity and cost precision', () => {
  const quantity = toScaledInteger('1.2345', 4, 10);
  const cost = toScaledInteger('12.3456', 4, 8);
  assert.equal(quantity, 12345n);
  assert.equal(cost, 123456n);
  assert.equal(multiplyScaledToCents(quantity, cost, 4), 1524n);
  assert.equal(toScaledInteger('0.00001', 4, 10), null);
  assert.equal(toScaledInteger('100000000', 4, 8), null);
});

test('budget separates ingredient consumption from purchasing cash needs and leaves unknown costs incomplete', () => {
  const result = calculateBudget({ previousWeek: { revenue: 200, cashCollected: 50, recordedExpenses: 20 }, proposedRevenue: 300, productionCost: 50, purchasingCost: 40, operatingBudget: 30, maximumPurchasingBudget: 35 });
  assert.equal(result.estimatedProfitAfterKnownCosts, 230);
  assert.equal(result.budgetNeed, 40);
  assert.equal(result.operatingBudgetShortfall, 10);
  assert.equal(result.purchaseBudgetShortfall, 5);
  assert.equal(result.completeness.fullOperatingBudgetAvailable, false);
  assert.equal(calculateBudget({ purchasingCost: 20, operatingBudget: 30 }).operatingBudgetShortfall, null);
  assert.equal(normalizeUnit(1000, 'g', 'kg'), 1);
  assert.equal(normalizeUnit(1, 'kg', 'piece'), null);
});
