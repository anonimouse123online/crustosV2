import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateShiftFinancials, formatMoneyCents, getSundayWeekStart, manilaBusinessDate } from './shift-reports.js';

const baseReport = {
  cashSales: '100.10', gcashSales: '50.20', mayaSales: '0.00', cardSales: '0.00', bankTransferSales: '0.00', otherNonCashSales: '0.00',
  refunds: '5.00', discounts: '2.00', cashRefundsPaid: '3.00', openingCash: '500.00', countedClosingCash: '590.10',
};

test('cash reconciliation uses exact cents and includes only cash-drawer expenses', () => {
  const result = calculateShiftFinancials(baseReport,
    [{ amount: '10.20', paymentMethod: 'cash', paymentSource: 'shift_cash_drawer' }, { amount: '50.00', paymentMethod: 'gcash', paymentSource: 'gcash_wallet' }],
    [{ movementType: 'other_inflow', amount: '5.00' }, { movementType: 'transfer_out', amount: '1.00' }],
    [{ direction: 'addition', amount: '1.00' }]);
  assert.deepEqual(result, {
    reportedSalesTotal: '144.30', cashExpensesTotal: '10.20', expectedClosingCash: '590.90',
    countedClosingCash: '590.10', cashVariance: '-0.80', varianceKind: 'shortage',
  });
  assert.equal(formatMoneyCents(100000000000000001n), '1000000000000000.01');
});

test('cash calculation identifies balanced and overage reports, and rejects refunds exceeding sales', () => {
  const balanced = calculateShiftFinancials({ ...baseReport, cashSales: '100.00', gcashSales: '0', refunds: '0', discounts: '0', cashRefundsPaid: '0', openingCash: '0', countedClosingCash: '100.00' });
  const overage = calculateShiftFinancials({ ...baseReport, cashSales: '100.00', gcashSales: '0', refunds: '0', discounts: '0', cashRefundsPaid: '0', openingCash: '0', countedClosingCash: '101.00' });
  assert.equal(balanced.varianceKind, 'balanced');
  assert.equal(balanced.cashVariance, '0.00');
  assert.equal(overage.varianceKind, 'overage');
  assert.throws(() => calculateShiftFinancials({ ...baseReport, cashSales: '1.00', gcashSales: '0', refunds: '2.00' }), { code: 'INVALID_SALES_TOTAL' });
});

test('Manila business dates and Sunday-to-Saturday week boundaries are calendar based', () => {
  assert.equal(manilaBusinessDate(new Date('2026-10-31T18:00:00.000Z')), '2026-11-01');
  assert.equal(getSundayWeekStart('2026-11-04'), '2026-11-01');
});
