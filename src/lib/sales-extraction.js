const quantityFields = ['beginning_qty', 'produced_qty', 'pull_out_qty', 'delivery_out_qty', 'returns_in_qty', 'ending_balance'];
const extractionToFormFields = [
  ['beginning_qty', 'beginningQty'], ['produced_qty', 'producedQty'], ['pull_out_qty', 'pullOutQty'],
  ['delivery_out_qty', 'deliveryOutQty'], ['returns_in_qty', 'returnsInQty'], ['ending_balance', 'endingBalance'], ['unit_price', 'unitPrice'],
];

function productIdOf(line) {
  return line?.selectedProductId || line?.match?.matched_product_id || '';
}

function provided(value) {
  return value !== null && value !== undefined && value !== '';
}

export function validateSalesExtraction(extraction, catalog) {
  const products = Array.isArray(extraction?.products) ? extraction.products : [];
  const catalogIds = new Set((Array.isArray(catalog) ? catalog : []).map(item => item.id));
  const selected = products.map(productIdOf);
  const errors = products.map((line, index) => {
    const rowErrors = [];
    const productId = selected[index];
    if (!productId || !catalogIds.has(productId)) rowErrors.push('Choose a product from this bakery’s active catalog.');
    if (typeof line?.product_name !== 'string' || !line.product_name.trim() || line.product_name.length > 160) rowErrors.push('Product name is missing or invalid.');
    for (const field of quantityFields) {
      const value = line?.[field];
      if (provided(value) && (!Number.isSafeInteger(value) || value < 0 || value > 999999999)) rowErrors.push(`${field.replaceAll('_', ' ')} must be a whole number from 0 to 999,999,999.`);
    }
    const price = line?.unit_price;
    if (provided(price) && (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 10_000_000 || Number(price.toFixed(2)) !== price)) rowErrors.push('Unit price must be a valid amount with at most two decimal places.');
    if (provided(line?.confidence) && (typeof line.confidence !== 'number' || !Number.isFinite(line.confidence) || line.confidence < 0 || line.confidence > 1)) rowErrors.push('Confidence must be between 0 and 1.');
    return rowErrors;
  });
  const countByProduct = new Map();
  for (const productId of selected.filter(Boolean)) countByProduct.set(productId, (countByProduct.get(productId) || 0) + 1);
  selected.forEach((productId, index) => {
    if (productId && countByProduct.get(productId) > 1) errors[index].push('This product is selected more than once. Remove or rematch duplicate rows.');
  });
  return { valid: products.length > 0 && errors.every(items => items.length === 0), errors };
}

/** Merge reviewed extraction into blank fields only; existing staff-entered values are preserved. */
export function applyReviewedSalesExtraction(currentRows, extraction, catalog) {
  const validation = validateSalesExtraction(extraction, catalog);
  if (!validation.valid) return { rows: currentRows, errors: validation.errors, preservedCount: 0, applied: false };
  const rows = [...currentRows];
  let preservedCount = 0;
  for (const line of extraction.products) {
    const productId = productIdOf(line);
    const existingIndex = rows.findIndex(row => row.productId === productId);
    const existing = existingIndex >= 0 ? rows[existingIndex] : {
      productId, kg: '', beginningQty: '', producedQty: '', pullOutQty: '', deliveryOutQty: '', returnsInQty: '', endingBalance: '',
      quantitySold: '', unitPrice: '', inventoryCounted: true, openingStockSource: 'manual', openingStockExplanation: '', discrepancyExplanation: '',
    };
    const merged = { ...existing, productId, openingStockSource: existing.openingStockSource || 'manual' };
    for (const [source, target] of extractionToFormFields) {
      if (!provided(line[source])) continue;
      if (provided(existing[target])) { preservedCount += 1; continue; }
      merged[target] = String(line[source]);
    }
    if (existingIndex >= 0) rows[existingIndex] = merged;
    else rows.push(merged);
  }
  return { rows, errors: validation.errors, preservedCount, applied: true };
}
