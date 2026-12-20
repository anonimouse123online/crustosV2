import test from 'node:test';
import assert from 'node:assert/strict';
import { assertReportConfirmationAccess, buildConfirmationWarnings, requireConfirmationAcknowledgement } from './shift-report-confirmation.js';

const report = (overrides = {}) => ({
  branchId: 'branch-a', reporterId: 'user-a', status: 'submitted',
  cashSales: '10.00', gcashSales: '0.00', mayaSales: '0.00', cardSales: '0.00', bankTransferSales: '0.00', otherNonCashSales: '0.00',
  reportedSalesTotal: '10.00', countedClosingCash: '8.00', cashVariance: '-2.00',
  productSales: [],
  ...overrides,
});

test('confirmation warnings expose cash shortages, product reconciliation, and missing quantities', () => {
  const warnings = buildConfirmationWarnings(report());
  assert.deepEqual(warnings.map(item => item.code), ['cash_shortage','sales_reconciliation','product_quantities_missing']);
  assert.equal(warnings[0].amount, '-2.00');
  assert.match(warnings[2].message, /product quantities/i);
});

test('a balanced report with product quantities has no material confirmation warning', () => {
  const warnings = buildConfirmationWarnings(report({
    countedClosingCash: '10.00', cashVariance: '0.00',
    productSales: [{ quantitySold: 2, lineTotal: '10.00', inventoryCounted: true, productNameSnapshot: 'Pandesal' }],
  }));
  assert.deepEqual(warnings, []);
});

test('report confirmation requires an eligible account and persisted operational branch, and identifies self-confirmation', () => {
  const user = { role: 'admin', sub: 'user-a', assignedBranchId: 'branch-a', authorizedBranchIds: ['branch-a','branch-b'], branchId: 'branch-b', viewedBranchId: 'branch-b' };
  assert.equal(assertReportConfirmationAccess(user, report()), true);
  assert.equal(assertReportConfirmationAccess({ ...user, sub: 'user-b' }, report()), false);
  assert.throws(() => assertReportConfirmationAccess({ ...user, role: 'cashier' }, report()), { code: 'FORBIDDEN' });
  assert.throws(() => assertReportConfirmationAccess({ ...user, assignedBranchId: 'branch-b' }, report()), { code: 'BRANCH_FORBIDDEN' });
  assert.equal(assertReportConfirmationAccess({ ...user, role: 'owner', sub: 'owner-a', authorizedBranchIds: ['branch-a'] }, report()), false);
});

test('confirmation requires explicit acknowledgement and a note when material issues exist', () => {
  const warnings = buildConfirmationWarnings(report());
  assert.throws(() => requireConfirmationAcknowledgement({ acknowledged: false, explanation: 'Short drawer' }, warnings), { code: 'CONFIRMATION_ACKNOWLEDGEMENT_REQUIRED' });
  assert.throws(() => requireConfirmationAcknowledgement({ acknowledged: true, explanation: '  ' }, warnings), { code: 'CONFIRMATION_NOTE_REQUIRED' });
  assert.equal(requireConfirmationAcknowledgement({ acknowledged: true, explanation: 'Explained cash shortage' }, warnings), 'Explained cash shortage');
  assert.equal(requireConfirmationAcknowledgement({ acknowledged: true }, []), '');
});
