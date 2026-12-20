import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSpreadsheetImportReviewable, classifyDraftImportRows, summarizeSpreadsheetImportReview } from './spreadsheet-import-review.js';

const row = (overrides = {}) => ({
  sourceSheet: 'Shift A', sourceRow: 2, sourceRowId: 'row-2',
  businessDate: '2026-07-29', shiftType: 'morning', productKey: 'bread', productName: 'Bread',
  productMatch: 'existing', productId: 'product-1',
  beginningQty: 5, producedQty: 2, pullOutQty: 1, deliveryReturnQty: 0, endingQty: 4, quantitySold: 2,
  unitPrice: 5, totalAmount: 10, amountMatches: true, movementMatches: true,
  validationIssues: [], excluded: false,
  ...overrides,
});

test('acknowledged advisory findings remain unresolved without blocking a valid draft', () => {
  const payload = {
    rows: [row()],
    warnings: [{ code: 'PRODUCT_PRICE_VARIANCE', sheet: 'Shift A', row: 2 }],
    investigation: { findings: [{ id: 'finding-1', status: 'Open', acknowledgment: { acknowledgedAt: '2026-11-10T00:00:00.000Z' } }] },
  };
  const summary = assertSpreadsheetImportReviewable(payload);
  assert.equal(summary.blockingRecordCount, 0);
  assert.equal(summary.advisoryWarningCount, 1);
  assert.equal(summary.unresolvedFindingCount, 1);
  assert.equal(summary.acknowledgedFindingCount, 1);
});

test('blocking source rows cannot be bypassed through acknowledgment', () => {
  const payload = {
    rows: [row({ totalAmount: null, amountMatches: false, validationIssues: [{ code: 'MISSING_SOURCE_QUANTITY', field: 'totalAmount' }] })],
    warnings: [{ code: 'LINE_AMOUNT_MISSING', sheet: 'Shift A', row: 2 }],
    investigation: { findings: [{ id: 'finding-1', status: 'Open', acknowledgment: { acknowledgedAt: '2026-11-10T00:00:00.000Z' } }] },
  };
  assert.equal(summarizeSpreadsheetImportReview(payload).blockingRecordCount, 1);
  assert.throws(() => assertSpreadsheetImportReviewable(payload), { code: 'IMPORT_VALIDATION_BLOCKED' });
});

test('whole-shift exclusion retains reasons and permits only complete included shifts', () => {
  const excluded = row({ sourceSheet: 'Shift A', sourceRow: 2, sourceRowId: 'row-a', excluded: true, exclusion: { reason: 'Verified source page is missing.', reviewerId: 'owner-1' } });
  const included = row({ sourceSheet: 'Shift B', sourceRow: 2, sourceRowId: 'row-b', businessDate: '2026-07-30', shiftType: 'night' });
  const includedNew = row({ sourceSheet: 'Shift B', sourceRow: 3, sourceRowId: 'row-c', businessDate: '2026-07-30', shiftType: 'night', productName: 'New Bread', productKey: 'new bread', productMatch: 'new', productId: null });
  const payload = { rows: [excluded, included, includedNew], warnings: [{ code: 'LINE_AMOUNT_MISSING', sheet: 'Shift A', row: 2 }] };
  const summary = assertSpreadsheetImportReviewable(payload);
  assert.equal(summary.sourceRowCount, 3);
  assert.equal(summary.includedRowCount, 2);
  assert.equal(summary.excludedRowCount, 1);
  assert.equal(summary.excludedShiftCount, 1);
  assert.equal(summary.includedMatchedProductCount, 1);
  assert.equal(summary.includedNewProductCount, 1);
  assert.equal(summary.blockingRecordCount, 0);
  assert.equal(summary.shifts.find(shift => shift.excluded).exclusion.reason, 'Verified source page is missing.');
});

test('partial shift exclusion is rejected and cannot produce a misleading draft', () => {
  const payload = {
    rows: [
      row({ sourceRowId: 'row-a1', excluded: true, exclusion: { reason: 'Invalid source row.' } }),
      row({ sourceRow: 3, sourceRowId: 'row-a2' }),
    ],
  };
  assert.equal(summarizeSpreadsheetImportReview(payload).mixedExclusionShiftCount, 1);
  assert.throws(() => assertSpreadsheetImportReviewable(payload), { code: 'IMPORT_PARTIAL_SHIFT_EXCLUSION' });
});

test('an import cannot be confirmed when every source shift is excluded', () => {
  const payload = { rows: [row({ excluded: true, exclusion: { reason: 'No verifiable original.' } })] };
  assert.throws(() => assertSpreadsheetImportReviewable(payload), { code: 'IMPORT_NO_INCLUDED_RECORDS' });
});

test('draft-with-issues classification links only structurally safe unique catalog lines', () => {
  const rows=[
    row({sourceRowId:'safe',productId:'product-safe'}),
    row({sourceRowId:'blank-money',sourceRow:3,totalAmount:null,amountMatches:false,validationIssues:[{code:'MISSING_SOURCE_QUANTITY',field:'totalAmount'}]}),
    row({sourceRowId:'new-product',sourceRow:4,productName:'New Bread',productKey:'new bread',productId:null,productMatch:'new'}),
    row({sourceRowId:'duplicate-a',sourceRow:5,productId:'product-duplicate'}),
    row({sourceRowId:'duplicate-b',sourceRow:6,productId:'product-duplicate'}),
    row({sourceRowId:'missing-structure',sourceRow:7,businessDate:null,shiftType:null,productName:'Unknown'}),
  ];
  const result=classifyDraftImportRows(rows);
  assert.equal(result.draftEligibleRowCount,1);
  assert.equal(result.pendingReviewRowCount,5);
  assert.equal(result.expectedDraftReports,1);
  assert.equal(result.unverifiedProposedProductCount,1);
  assert.deepEqual(result.outcomes.filter(item=>item.sourceRowId.startsWith('duplicate')).map(item=>item.disposition),['pending_review','pending_review']);
});
