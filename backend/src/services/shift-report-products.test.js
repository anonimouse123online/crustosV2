import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProductDiscrepancies, calculateProductLine, prepareProductSales } from './shift-report-products.js';
import { summarizeProductSales } from './shift-reports.js';

const catalog = [
  { id: 'bread-a', name: 'Pandesal', branchId: null },
  { id: 'bread-b', name: 'Ensaymada', branchId: 'branch-a' },
  { id: 'bread-c', name: 'Other bakery item', branchId: 'branch-b' },
];
const tx = { product: { findMany: async ({ where }) => catalog.filter(product => where.id.in.includes(product.id)) } };

test('product line math uses integer cents and positive whole quantities', () => {
  assert.deepEqual(calculateProductLine(120, '3.00'), { unitPrice: '3.00', lineTotal: '360.00' });
  assert.deepEqual(calculateProductLine(3, '0.10'), { unitPrice: '0.10', lineTotal: '0.30' });
  assert.throws(() => calculateProductLine(0, '1.00'), { code: 'INVALID_PRODUCT_QUANTITY' });
  assert.throws(() => calculateProductLine(1.5, '1.00'), { code: 'INVALID_PRODUCT_QUANTITY' });
  assert.throws(() => calculateProductLine(1, '-1.00'), { code: 'INVALID_AMOUNT' });
});

test('inventory movement calculations derive quantity sold and cents from reported stock counts', async () => {
  const [line] = await prepareProductSales(tx, 'branch-a', [{
    productId: 'bread-a', inventoryCounted: true, beginningQty: 20, producedQty: 8,
    pullOutQty: 2, deliveryOutQty: 5, returnsInQty: 4, endingBalance: 10,
    unitPrice: '0.10', openingStockSource: 'manual', openingStockExplanation: 'Counted opening tray',
  }]);
  assert.equal(line.quantitySold, 15);
  assert.equal(line.lineTotal, '1.50');
  assert.equal(line.beginningQty + line.producedQty + line.returnsInQty - line.pullOutQty - line.deliveryOutQty - line.endingBalance, line.quantitySold);
});

test('negative stock calculations are retained and require an explanation before submission', async () => {
  const [line] = await prepareProductSales(tx, 'branch-a', [{
    productId: 'bread-a', inventoryCounted: true, beginningQty: 2, producedQty: 0,
    pullOutQty: 0, deliveryOutQty: 0, returnsInQty: 0, endingBalance: 5,
    unitPrice: '2.00', openingStockSource: 'manual', openingStockExplanation: 'Counted at opening',
  }]);
  assert.equal(line.quantitySold, -3);
  assert.equal(line.lineTotal, '-6.00');
  assert.throws(() => assertProductDiscrepancies([line]), { code: 'PRODUCT_DISCREPANCY_EXPLANATION_REQUIRED' });
  assert.doesNotThrow(() => assertProductDiscrepancies([{ ...line, discrepancyExplanation: 'Stock count reviewed' }]));
});

test('manual opening stock requires a reason', async () => {
  await assert.rejects(prepareProductSales(tx, 'branch-a', [{
    productId: 'bread-a', inventoryCounted: true, beginningQty: 1, producedQty: 0,
    pullOutQty: 0, deliveryOutQty: 0, returnsInQty: 0, endingBalance: 1,
    unitPrice: '1.00', openingStockSource: 'manual', openingStockExplanation: '',
  }]), { code: 'OPENING_STOCK_EXPLANATION_REQUIRED' });
});

test('previous-shift opening stock is checked against the permitted prior report', async () => {
  const carryoverTx = { ...tx, shiftReport: { findUnique: async () => ({ productSales: [{ productId: 'bread-a', endingBalance: 10 }] }) } };
  const line = { productId: 'bread-a', inventoryCounted: true, beginningQty: 10, producedQty: 0, pullOutQty: 0, deliveryOutQty: 0, returnsInQty: 0, endingBalance: 10, unitPrice: '1.00', openingStockSource: 'previous_shift' };
  const [prepared] = await prepareProductSales(carryoverTx, 'branch-a', [line], { businessDate: new Date('2026-08-02T00:00:00.000Z'), shiftType: 'morning' });
  assert.equal(prepared.beginningQty, 10);
  await assert.rejects(prepareProductSales(carryoverTx, 'branch-a', [{ ...line, beginningQty: 9 }], { businessDate: new Date('2026-08-02T00:00:00.000Z'), shiftType: 'morning' }), { code: 'OPENING_STOCK_CARRYOVER_MISMATCH' });
});

test('product lines validate branch scope and save catalog name and supplied price snapshots', async () => {
  const lines = await prepareProductSales(tx, 'branch-a', [
    { productId: 'bread-a', quantitySold: 2, unitPrice: '3.25' },
    { productId: 'bread-b', quantitySold: 1, unitPrice: '8.50' },
  ]);
  assert.deepEqual(lines, [
    { productId: 'bread-a', productNameSnapshot: 'Pandesal', quantitySold: 2, unitPrice: '3.25', lineTotal: '6.50' },
    { productId: 'bread-b', productNameSnapshot: 'Ensaymada', quantitySold: 1, unitPrice: '8.50', lineTotal: '8.50' },
  ]);
  await assert.rejects(prepareProductSales(tx, 'branch-a', [{ productId: 'bread-c', quantitySold: 1, unitPrice: '5.00' }]), { code: 'BRANCH_FORBIDDEN' });
  await assert.rejects(prepareProductSales(tx, 'branch-a', [{ productId: 'missing', quantitySold: 1, unitPrice: '1.00' }]), { code: 'PRODUCT_UNAVAILABLE' });
  await assert.rejects(prepareProductSales(tx, 'branch-a', [
    { productId: 'bread-a', quantitySold: 1, unitPrice: '2.00' },
    { productId: 'bread-a', quantitySold: 2, unitPrice: '2.00' },
  ]), { code: 'DUPLICATE_SHIFT_PRODUCT' });
});

test('product sales summary compares gross product lines with gross payment entries without netting refunds or discounts', () => {
  const result = summarizeProductSales({ cashSales: '100.00', gcashSales: '25.00', refunds: '10.00', discounts: '5.00' }, [
    { quantitySold: 10, lineTotal: '100.00' }, { quantitySold: 2, lineTotal: '20.00' },
  ]);
  assert.deepEqual(result, {
    totalQuantitySold: 12,
    grossProductSales: '120.00',
    totalRecordedPayments: '125.00',
    salesReconciliationDifference: '5.00',
  });
});
