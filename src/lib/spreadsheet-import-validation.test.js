import test from 'node:test';
import assert from 'node:assert/strict';
import { getImportConfirmationBlockers, isImportConfirmationDisabled } from './spreadsheet-import-validation.js';

test('confirmation does not require every paginated source row to be loaded in the browser', () => {
  assert.equal(isImportConfirmationDisabled({
    jobStatus: 'review_ready',
    loadedRowCount: 250,
    totalRowCount: 1794,
  }), false);
});

test('confirmation remains disabled for actual server-reported blocking rows', () => {
  const blockers = getImportConfirmationBlockers([
    { code: 'LINE_AMOUNT_MISSING', sheet: 'Morning', row: 5 },
    { code: 'DELIVERY_RETURN_REVIEW', sheet: 'Morning', row: 5 },
    { code: 'DELIVERY_RETURN_REVIEW', sheet: 'Evening', row: 5 },
    { code: 'INVENTORY_MOVEMENT_MISMATCH', sheet: 'Morning', row: 6 },
  ]);

  assert.equal(blockers.affectedRowCount, 3);
  assert.equal(blockers.warnings.length, 4);
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'review_ready', blockedRowCount: blockers.affectedRowCount }), true);
});

test('read-only cross-branch oversight cannot confirm an import', () => {
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'review_ready', readOnly: true }), true);
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'review_ready', readOnly: false }), false);
});

test('confirmation preserves approval, search, processing, and job-status requirements', () => {
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'review_ready', requiresPriceApproval: true, priceApproved: false }), true);
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'review_ready', requiresManualApproval: true, manualApproved: false }), true);
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'review_ready', searchActive: true }), true);
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'processing' }), true);
  assert.equal(isImportConfirmationDisabled({ jobStatus: 'review_ready', confirming: true }), true);
});
