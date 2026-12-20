import { AppError } from '../errors.js';
import { formatMoneyCents, parseMoneyCents } from './shift-reports.js';

const MAX_LINE_TOTAL_CENTS = 99999999999999n;
const quantityField = value => Number.isInteger(value) && value >= 0 && value <= 999999999;

export function calculateProductLine(quantitySold, unitPrice) {
  if (!Number.isInteger(quantitySold) || quantitySold <= 0 || quantitySold > 999999) {
    throw new AppError(400, 'Product quantity must be a positive whole number.', 'INVALID_PRODUCT_QUANTITY');
  }
  const unitPriceCents = parseMoneyCents(unitPrice, 'Unit price');
  const lineTotalCents = unitPriceCents * BigInt(quantitySold);
  if (lineTotalCents > MAX_LINE_TOTAL_CENTS) throw new AppError(400, 'Product line total exceeds the supported amount.', 'INVALID_PRODUCT_TOTAL');
  return { unitPrice: formatMoneyCents(unitPriceCents), lineTotal: formatMoneyCents(lineTotalCents) };
}

export async function prepareProductSales(tx, branchId, lines, reportContext = null) {
  if (lines.length > 200) throw new AppError(400, 'A shift report can contain at most 200 products.', 'INVALID_PRODUCT_SALES');
  const productIds = lines.map(line => line.productId);
  if (new Set(productIds).size !== productIds.length) throw new AppError(400, 'Each product can appear only once in a shift report.', 'DUPLICATE_SHIFT_PRODUCT');
  const products = productIds.length ? await tx.product.findMany({
    where: { id: { in: productIds }, status: 'active' },
    select: { id: true, name: true, branchId: true },
  }) : [];
  if (products.length !== productIds.length) throw new AppError(400, 'One or more products are unavailable.', 'PRODUCT_UNAVAILABLE');
  const byId = new Map(products.map(product => [product.id, product]));
  let carriedStock = new Map();
  if (lines.some(line => line.inventoryCounted && line.openingStockSource === 'previous_shift')) {
    if (!reportContext) throw new AppError(400, 'Previous-shift stock cannot be asserted without report context.', 'INVALID_OPENING_STOCK_SOURCE');
    const priorDate = new Date(reportContext.businessDate);
    if (reportContext.shiftType === 'morning') priorDate.setUTCDate(priorDate.getUTCDate() - 1);
    const priorShiftType = reportContext.shiftType === 'morning' ? 'night' : 'morning';
    const prior = await tx.shiftReport.findUnique({
      where: { branchId_businessDate_shiftType: { branchId, businessDate: priorDate, shiftType: priorShiftType } },
      select: { productSales: { select: { productId: true, endingBalance: true } } },
    });
    carriedStock = new Map((prior?.productSales || []).map(line => [line.productId, line.endingBalance]));
  }
  return lines.map(line => {
    const product = byId.get(line.productId);
    if (product.branchId && product.branchId !== branchId) throw new AppError(403, 'Product belongs to another branch.', 'BRANCH_FORBIDDEN');
    if (line.inventoryCounted) {
      for (const field of ['beginningQty','producedQty','pullOutQty','deliveryOutQty','returnsInQty','endingBalance']) {
        if (!quantityField(line[field])) throw new AppError(400, `${field} must be a nonnegative whole quantity.`, 'INVALID_PRODUCT_QUANTITY');
      }
      if (line.kg != null && !/^(?:\d{1,7})(?:\.\d{1,3})?$/.test(String(line.kg))) throw new AppError(400, 'KG must be a nonnegative quantity with up to three decimal places.', 'INVALID_PRODUCT_KG');
      const openingStockSource = line.openingStockSource === 'previous_shift' ? 'previous_shift' : 'manual';
      if (openingStockSource === 'previous_shift' && carriedStock.get(product.id) !== line.beginningQty) throw new AppError(400, 'Opening stock does not match the authorized previous shift closing balance.', 'OPENING_STOCK_CARRYOVER_MISMATCH');
      if (openingStockSource === 'manual' && String(line.openingStockExplanation || '').trim().length < 3) throw new AppError(400, 'Explain the manually entered opening stock.', 'OPENING_STOCK_EXPLANATION_REQUIRED');
      const available = line.beginningQty + line.producedQty + line.returnsInQty - line.pullOutQty - line.deliveryOutQty;
      const quantitySold = available - line.endingBalance;
      if (!Number.isSafeInteger(quantitySold)) throw new AppError(400, 'Product quantity exceeds the supported range.', 'INVALID_PRODUCT_QUANTITY');
      const unitPriceCents = parseMoneyCents(line.unitPrice, 'Unit price');
      const lineTotalCents = unitPriceCents * BigInt(quantitySold);
      if (lineTotalCents > MAX_LINE_TOTAL_CENTS || lineTotalCents < -MAX_LINE_TOTAL_CENTS) throw new AppError(400, 'Product line total exceeds the supported amount.', 'INVALID_PRODUCT_TOTAL');
      return {
        productId: product.id, productNameSnapshot: product.name,
        kg: line.kg == null || line.kg === '' ? null : String(line.kg),
        beginningQty: line.beginningQty, producedQty: line.producedQty, pullOutQty: line.pullOutQty,
        deliveryOutQty: line.deliveryOutQty, returnsInQty: line.returnsInQty, endingBalance: line.endingBalance,
        inventoryCounted: true, openingStockSource,
        openingStockExplanation: openingStockSource === 'manual' ? String(line.openingStockExplanation).trim() : null,
        discrepancyExplanation: line.discrepancyExplanation?.trim() || null,
        quantitySold, unitPrice: formatMoneyCents(unitPriceCents), lineTotal: formatMoneyCents(lineTotalCents),
      };
    }
    // Preserve saved product-sale records submitted by older clients.
    const totals = calculateProductLine(line.quantitySold, line.unitPrice);
    return {
      productId: product.id,
      productNameSnapshot: product.name,
      quantitySold: line.quantitySold,
      ...totals,
    };
  });
}

export function assertProductDiscrepancies(lines = []) {
  const unresolved = lines.some(line => line.inventoryCounted && line.quantitySold < 0 && (line.discrepancyExplanation || '').trim().length < 3);
  if (unresolved) throw new AppError(400, 'Explain every negative quantity sold or correct the stock counts before submitting.', 'PRODUCT_DISCREPANCY_EXPLANATION_REQUIRED');
}
