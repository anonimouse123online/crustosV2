export const IMPORT_CONFIRMATION_BLOCKING_WARNING_CODES = new Set([
  'LINE_AMOUNT_MISSING',
  'LINE_AMOUNT_MISMATCH',
  'DELIVERY_RETURN_REVIEW',
  'DUPLICATE_PRODUCT_IN_SHIFT',
  'AMBIGUOUS_PRODUCT',
  'INVENTORY_MOVEMENT_MISMATCH',
  'MISSING_SOURCE_QUANTITY',
  'INVALID_SOURCE_QUANTITY',
]);

const warningRowKey = warning => {
  if (warning?.sourceRowId) return `id:${warning.sourceRowId}`;
  if (warning?.sheet != null && warning?.row != null) return `${warning.sheet}:${warning.row}`;
  return null;
};

export function getImportConfirmationBlockers(warnings = []) {
  const blockingWarnings = warnings.filter(warning => IMPORT_CONFIRMATION_BLOCKING_WARNING_CODES.has(warning.code));
  const affectedRows = new Set(blockingWarnings.map(warningRowKey).filter(Boolean));
  return {
    warnings: blockingWarnings,
    affectedRowCount: affectedRows.size,
    countsByCode: blockingWarnings.reduce((counts, warning) => {
      counts[warning.code] = (counts[warning.code] || 0) + 1;
      return counts;
    }, {}),
  };
}

export function isImportConfirmationDisabled({
  confirming = false,
  searchActive = false,
  requiresPriceApproval = false,
  priceApproved = false,
  requiresManualApproval = false,
  manualApproved = false,
  blockedRowCount = 0,
  jobStatus,
  readOnly = false,
}) {
  return readOnly || confirming || searchActive || (requiresPriceApproval && !priceApproved) ||
    (requiresManualApproval && !manualApproved) || blockedRowCount > 0 || jobStatus !== 'review_ready';
}
