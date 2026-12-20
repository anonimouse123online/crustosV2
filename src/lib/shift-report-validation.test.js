import test from 'node:test';
import assert from 'node:assert/strict';
import { getAttachmentStatus, getShiftReportValidationIssues, mapShiftReportApiError } from './shift-report-validation.js';

const validForm = () => ({
  businessDate: '2026-11-06', cashSales: '100.00', gcashSales: '0', mayaSales: '0', cardSales: '0', bankTransferSales: '0', otherNonCashSales: '0', refunds: '0', discounts: '0', cashRefundsPaid: '0', openingCash: '500.00', countedClosingCash: '600.00', cashierExplanation: '',
  productSales: [{ productId: 'p1', beginningQty: '10', producedQty: '2', pullOutQty: '1', deliveryOutQty: '1', returnsInQty: '0', endingBalance: '5', unitPrice: '20.00', kg: '', openingStockSource: 'previous_shift', openingStockExplanation: '', discrepancyExplanation: '' }], expenses: [], cashMovements: [], salesAdjustments: [],
});

test('valid product movement and balanced shift submit without rewriting form data', () => {
  const form = validForm();
  const before = structuredClone(form);
  assert.deepEqual(getShiftReportValidationIssues(form, 'submit'), []);
  assert.deepEqual(form, before);
});

test('invalid values and unexplained negative inventory point to the affected fields', () => {
  const form = validForm();
  form.productSales[0].endingBalance = '12';
  form.countedClosingCash = '';
  form.refunds = '10.00';
  form.cashRefundsPaid = '12.00';
  const issues = getShiftReportValidationIssues(form, 'submit');
  const codes = issues.map(issue => issue.code);
  assert.ok(codes.includes('PRODUCT_DISCREPANCY_EXPLANATION_REQUIRED'));
  assert.ok(codes.includes('CLOSING_COUNT_REQUIRED'));
  assert.ok(codes.includes('INVALID_CASH_REFUNDS'));
  assert.ok(issues.some(issue => issue.fieldIds.includes('product-0-discrepancyExplanation')));
});

test('documented negative stock and cash variance remain visible but are accepted by form validation', () => {
  const form = validForm();
  form.productSales[0].endingBalance = '12';
  form.productSales[0].discrepancyExplanation = 'Physical count confirmed';
  form.countedClosingCash = '590';
  form.cashierExplanation = 'Recorded drawer shortage';
  assert.deepEqual(getShiftReportValidationIssues(form, 'submit'), []);
});

test('API errors map to safe actionable messages and duplicate lookup action', () => {
  assert.equal(mapShiftReportApiError({ code: 'SHIFT_REPORT_EXISTS' }).action, 'find-existing');
  assert.deepEqual(mapShiftReportApiError({ code: 'CLOSING_COUNT_REQUIRED' }).fieldIds, ['countedClosingCash']);
});

test('attachment state reflects upload lifecycle including errors and removal', () => {
  assert.equal(getAttachmentStatus({ uploading: false, saved: false, selected: false, removed: false, error: '' }), 'empty');
  assert.equal(getAttachmentStatus({ uploading: true, saved: false, selected: true, removed: false, error: '' }), 'uploading');
  assert.equal(getAttachmentStatus({ uploading: false, saved: true, selected: true, removed: false, error: '' }), 'saved');
  assert.equal(getAttachmentStatus({ uploading: false, saved: false, selected: true, removed: false, error: 'network' }), 'failed');
  assert.equal(getAttachmentStatus({ uploading: false, saved: false, selected: false, removed: true, error: '' }), 'removed');
});
