export const IMPORT_BLOCKING_WARNING_CODES = new Set([
  'LINE_AMOUNT_MISSING',
  'LINE_AMOUNT_MISMATCH',
  'DELIVERY_RETURN_REVIEW',
  'DUPLICATE_PRODUCT_IN_SHIFT',
  'AMBIGUOUS_PRODUCT',
  'INVENTORY_MOVEMENT_MISMATCH',
  'MISSING_SOURCE_QUANTITY',
  'INVALID_SOURCE_QUANTITY',
  'MISSING_BUSINESS_DATE',
  'INVALID_BUSINESS_DATE',
  'MISSING_SHIFT_TYPE',
  'MISSING_PRODUCT_NAME',
]);

const shiftKey = row => `${row.businessDate}:${row.shiftType}`;
const rowKey = row => row.sourceRowId || `${row.sourceSheet}:${row.sourceRow}`;
const hasValidBusinessDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const requiredQuantities = ['beginningQty', 'producedQty', 'pullOutQty', 'deliveryReturnQty', 'endingQty', 'quantitySold'];

export function classifyDraftImportRows(rows = []) {
  const groups = new Map();
  for (const row of rows) {
    if (!hasValidBusinessDate(row.businessDate) || !['morning', 'night'].includes(row.shiftType)) continue;
    const key = shiftKey(row);
    groups.set(key, [...(groups.get(key) || []), row]);
  }

  const duplicateProductKeys = new Set();
  for (const group of groups.values()) {
    const occurrences = new Map();
    for (const row of group) {
      if (row.productMatch !== 'existing' || !row.productId) continue;
      occurrences.set(row.productId, [...(occurrences.get(row.productId) || []), row]);
    }
    for (const [productId, matches] of occurrences) {
      if (matches.length > 1) for (const row of matches) duplicateProductKeys.add(rowKey(row));
      // Product names can differ while resolving to the same catalog record.
      if (matches.length > 1 && !productId) for (const row of matches) duplicateProductKeys.add(rowKey(row));
    }
  }

  const outcomes = rows.map(row => {
    const reasons = [];
    if (!hasValidBusinessDate(row.businessDate)) reasons.push('Business date is missing or invalid.');
    if (!['morning', 'night'].includes(row.shiftType)) reasons.push('Shift is missing or invalid.');
    if (!String(row.productName || '').trim()) reasons.push('Product name is missing.');
    if (row.productMatch !== 'existing' || !row.productId) reasons.push('Product mapping is not verified against the assigned bakery catalog.');
    if (requiredQuantities.some(field => !Number.isInteger(row[field]) || row[field] < 0)) reasons.push('One or more required quantities are missing or invalid.');
    if (!Number.isFinite(row.unitPrice) || row.unitPrice < 0 || !Number.isFinite(row.totalAmount) || row.totalAmount < 0) reasons.push('A required financial value is missing or invalid.');
    if (row.kg != null && (!Number.isFinite(row.kg) || row.kg < 0)) reasons.push('Weight is invalid.');
    if ((row.validationIssues || []).length) reasons.push('Source values need correction.');
    if (row.deliveryReturnQty > 0 && !['delivery_out', 'returns_in', 'exclude_from_stock_reconciliation'].includes(row.deliveryReturnDisposition)) reasons.push('Delivery or return meaning is unverified.');
    if (duplicateProductKeys.has(rowKey(row))) reasons.push('Duplicate product lines must be investigated before linking them to one report.');
    return {
      sourceRowId: rowKey(row),
      disposition: reasons.length ? 'pending_review' : 'draft_linked',
      reasons: [...new Set(reasons)],
    };
  });

  const eligible = outcomes.filter(item => item.disposition === 'draft_linked');
  const eligibleIds = new Set(eligible.map(item => item.sourceRowId));
  const reportGroups = new Set(rows.filter(row => eligibleIds.has(rowKey(row)))
    .map(row => `${row.businessDate}:${row.shiftType}`));
  return {
    outcomes,
    draftEligibleRowCount: eligible.length,
    pendingReviewRowCount: rows.length - eligible.length,
    expectedDraftReports: reportGroups.size,
    unverifiedProposedProductCount: new Set(rows.filter(row => row.productMatch === 'new' && !row.productId).map(row => row.productKey || row.productName).filter(Boolean)).size,
  };
}
const isUnresolved = finding => finding && String(finding.status || 'Open').toLowerCase() !== 'resolved'
  && !(finding.active === false && /no longer reproduce|superseded/i.test(String(finding.explanation || '')));

export function summarizeSpreadsheetImportReview(payload = {}) {
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const includedRows = rows.filter(row => row.excluded !== true);
  const excludedRows = rows.filter(row => row.excluded === true);
  const groups = new Map();
  for (const row of rows) {
    if (!hasValidBusinessDate(row.businessDate) || !['morning','night'].includes(row.shiftType)) continue;
    groups.set(shiftKey(row), [...(groups.get(shiftKey(row)) || []), row]);
  }

  const blockingRows = new Set();
  const warnings = Array.isArray(payload.warnings) ? payload.warnings : [];
  for (const warning of warnings) {
    if (!IMPORT_BLOCKING_WARNING_CODES.has(warning.code)) continue;
    const row = includedRows.find(item => item.sourceSheet === warning.sheet && Number(item.sourceRow) === Number(warning.row));
    if (row) blockingRows.add(rowKey(row));
  }
  for (const row of includedRows) {
    const quantities = ['beginningQty', 'producedQty', 'pullOutQty', 'deliveryReturnQty', 'endingQty', 'quantitySold'];
    if ((row.validationIssues || []).length || quantities.some(field => !Number.isInteger(row[field]) || row[field] < 0)
      || !Number.isFinite(row.unitPrice) || row.unitPrice < 0 || !Number.isFinite(row.totalAmount) || row.totalAmount < 0
      || row.amountMatches !== true || !row.movementMatches || row.productMatch === 'ambiguous') blockingRows.add(rowKey(row));
  }
  for(const outcome of classifyDraftImportRows(includedRows).outcomes){
    if(outcome.reasons.some(reason=>reason.startsWith('Duplicate product lines'))) blockingRows.add(outcome.sourceRowId);
  }

  const mixedExclusionShiftCount = [...groups.values()].filter(group => group.some(row => row.excluded === true) && group.some(row => row.excluded !== true)).length;
  const shifts = [...groups.values()].map(group => ({
    businessDate: group[0].businessDate,
    shiftType: group[0].shiftType,
    rowCount: group.length,
    excluded: group.every(row => row.excluded === true),
    excludedRowCount: group.filter(row => row.excluded === true).length,
    exclusion: group.find(row => row.exclusion)?.exclusion || null,
  }));
  const findings = payload.investigation?.findings || [];
  const unresolvedFindings = findings.filter(isUnresolved);
  const includedShiftCount = [...groups.values()].filter(group => group.some(row => row.excluded !== true)).length;
  const excludedShiftCount = [...groups.values()].filter(group => group.every(row => row.excluded === true)).length;
  const draftEligibility=classifyDraftImportRows(includedRows);
  const duplicateProductCount=draftEligibility.outcomes.filter(outcome=>outcome.reasons.some(reason=>reason.startsWith('Duplicate product lines'))).length;
  const missingQuantityCount=rows.filter(row=>requiredQuantities.some(field=>!Number.isInteger(row[field])||row[field]<0)).length;
  const missingFinancialValueCount=rows.filter(row=>!Number.isFinite(row.unitPrice)||!Number.isFinite(row.totalAmount)).length;
  const inventoryMismatchCount=rows.filter(row=>row.movementMatches===false).length;
  const deliveryReturnDiscrepancyCount=rows.filter(row=>Number(row.deliveryReturnQty)>0&&(!row.deliveryReturnDisposition||row.movementMatches===false)).length;
  const unverifiedProductMappingCount=rows.filter(row=>row.productMatch!=='existing'||!row.productId).length;

  return {
    sourceRowCount: rows.length,
    includedRowCount: includedRows.length,
    excludedRowCount: excludedRows.length,
    includedShiftCount,
    excludedShiftCount,
    includedNewProductCount:new Set(includedRows.filter(row=>row.productMatch==='new'&&!row.productId).map(row=>row.productKey)).size,
    includedMatchedProductCount:new Set(includedRows.filter(row=>row.productMatch==='existing'&&row.productId).map(row=>row.productId)).size,
    mixedExclusionShiftCount,
    blockingRecordCount: blockingRows.size,
    draftEligibleRowCount:draftEligibility.draftEligibleRowCount,
    pendingReviewRowCount:draftEligibility.pendingReviewRowCount,
    expectedDraftReports:draftEligibility.expectedDraftReports,
    unverifiedProposedProductCount:draftEligibility.unverifiedProposedProductCount,
    missingQuantityCount,
    missingFinancialValueCount,
    duplicateProductCount,
    inventoryMismatchCount,
    deliveryReturnDiscrepancyCount,
    unverifiedProductMappingCount,
    advisoryWarningCount: warnings.filter(warning => !IMPORT_BLOCKING_WARNING_CODES.has(warning.code)).length,
    unresolvedFindingCount: unresolvedFindings.length,
    acknowledgedFindingCount: unresolvedFindings.filter(finding => Boolean(finding.acknowledgment?.acknowledgedAt)).length,
    shifts,
  };
}

export function assertSpreadsheetImportReviewable(payload = {}) {
  const summary = summarizeSpreadsheetImportReview(payload);
  if (summary.mixedExclusionShiftCount) {
    throw Object.assign(new Error('Exclude or include the entire shift. Partial shifts cannot be imported.'), { code: 'IMPORT_PARTIAL_SHIFT_EXCLUSION' });
  }
  if (!summary.includedRowCount) {
    throw Object.assign(new Error('At least one complete shift must remain included in the draft import.'), { code: 'IMPORT_NO_INCLUDED_RECORDS' });
  }
  if (summary.blockingRecordCount) {
    throw Object.assign(new Error(`${summary.blockingRecordCount} included source rows still have blocking validation errors. Correct them or exclude their entire shift before confirming.`), { code: 'IMPORT_VALIDATION_BLOCKED' });
  }
  return summary;
}
