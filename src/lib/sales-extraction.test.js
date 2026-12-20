import test from 'node:test';
import assert from 'node:assert/strict';
import { applyReviewedSalesExtraction, validateSalesExtraction } from './sales-extraction.js';

const catalog = [{ id: 'p1', name: 'Pandesal' }, { id: 'p2', name: 'Ensaymada' }];
const extraction = (products) => ({ products });
const row = (overrides = {}) => ({ product_name: 'Pandesal', selectedProductId: 'p1', beginning_qty: 10, produced_qty: 4, pull_out_qty: 0, delivery_out_qty: 0, returns_in_qty: 0, ending_balance: 5, unit_price: 3.5, ...overrides });

test('review validation rejects unknown catalog IDs, fractions, out-of-range values, and duplicate products', () => {
  assert.equal(validateSalesExtraction(extraction([row({ selectedProductId: 'foreign-id' })]), catalog).valid, false);
  assert.equal(validateSalesExtraction(extraction([row({ produced_qty: 2.5 })]), catalog).valid, false);
  assert.equal(validateSalesExtraction(extraction([row({ unit_price: 10_000_001 })]), catalog).valid, false);
  assert.equal(validateSalesExtraction(extraction([row(), row({ product_name: 'Other spelling', selectedProductId: 'p1' })]), catalog).valid, false);
});

test('applying reviewed extraction preserves existing staff values and fills only blanks', () => {
  const current = [{ productId: 'p1', beginningQty: '9', producedQty: '', unitPrice: '3.00', openingStockSource: 'previous_shift' }];
  const result = applyReviewedSalesExtraction(current, extraction([row()]), catalog);
  assert.equal(result.applied, true);
  assert.equal(result.rows[0].beginningQty, '9');
  assert.equal(result.rows[0].producedQty, '4');
  assert.equal(result.rows[0].unitPrice, '3.00');
  assert.equal(result.rows[0].openingStockSource, 'previous_shift');
  assert.equal(result.preservedCount, 2);
});

test('invalid review is atomic and does not change the form rows', () => {
  const current = [{ productId: 'p1', beginningQty: '2' }];
  const result = applyReviewedSalesExtraction(current, extraction([row(), row({ selectedProductId: 'p1' })]), catalog);
  assert.equal(result.applied, false);
  assert.equal(result.rows, current);
  assert.equal(result.errors.flat().some(message => message.includes('more than once')), true);
});
