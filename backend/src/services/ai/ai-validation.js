import { AppError } from '../../errors.js';

const fields = new Set(['productName','beginningQty','producedQty','pullOutQty','deliveryOutQty','returnsInQty','endingBalance','unitPrice','confidence']);
const nullableNumber = (value, max, field, { integer = false, decimalPlaces = null } = {}) => {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max || (integer && !Number.isInteger(value)) || (decimalPlaces != null && Number(value.toFixed(decimalPlaces)) !== value)) throw new AppError(502, `Groq returned an invalid ${field}.`, 'AI_INVALID_RESPONSE');
  return value;
};

function normalizeProductName(value) {
  return value.normalize('NFKC').toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function isRealDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseSalesExtraction(content) {
  let value;
  try { value = JSON.parse(content); } catch { throw new AppError(502, 'Groq returned unreadable structured data.', 'AI_INVALID_RESPONSE'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['reportDate','shift','totalSales','products','handwrittenNotes','warnings'].includes(key))) throw new AppError(502, 'Groq returned unexpected extraction fields.', 'AI_INVALID_RESPONSE');
  if (value.reportDate !== null && value.reportDate !== undefined && !isRealDate(value.reportDate)) throw new AppError(502, 'Groq returned an invalid report date.', 'AI_INVALID_RESPONSE');
  if (![null,undefined,'MORNING','NIGHT'].includes(value.shift)) throw new AppError(502, 'Groq returned an invalid shift.', 'AI_INVALID_RESPONSE');
  if (!Array.isArray(value.products) || value.products.length > 200) throw new AppError(502, 'Groq returned an invalid product list.', 'AI_INVALID_RESPONSE');
  const products = value.products.map(product => {
    if (!product || typeof product !== 'object' || Object.keys(product).some(key => !fields.has(key))) throw new AppError(502, 'Groq returned unexpected product fields.', 'AI_INVALID_RESPONSE');
    if (typeof product.productName !== 'string' || product.productName.trim().length < 1 || product.productName.length > 160) throw new AppError(502, 'Groq returned an invalid product name.', 'AI_INVALID_RESPONSE');
    return {
      productName: product.productName.trim(),
      beginningQty: nullableNumber(product.beginningQty ?? null, 999999999, 'beginning quantity', { integer: true }),
      producedQty: nullableNumber(product.producedQty ?? null, 999999999, 'produced quantity', { integer: true }),
      pullOutQty: nullableNumber(product.pullOutQty ?? null, 999999999, 'pull-out quantity', { integer: true }),
      deliveryOutQty: nullableNumber(product.deliveryOutQty ?? null, 999999999, 'delivery quantity', { integer: true }),
      returnsInQty: nullableNumber(product.returnsInQty ?? null, 999999999, 'return quantity', { integer: true }),
      endingBalance: nullableNumber(product.endingBalance ?? null, 999999999, 'ending balance', { integer: true }),
      unitPrice: nullableNumber(product.unitPrice ?? null, 10_000_000, 'unit price', { decimalPlaces: 2 }),
      confidence: nullableNumber(product.confidence ?? null, 1, 'confidence'),
    };
  });
  const names = new Set();
  for (const product of products) {
    const normalized = normalizeProductName(product.productName);
    if (names.has(normalized)) throw new AppError(502, 'Groq returned duplicate product rows. Review the source image and enter those rows manually.', 'AI_DUPLICATE_PRODUCT_ROWS');
    names.add(normalized);
  }
  const list = (items, name) => {
    if (items === undefined) return [];
    if (!Array.isArray(items) || items.length > 100 || items.some(item => typeof item !== 'string' || item.length > 500)) throw new AppError(502, `Groq returned invalid ${name}.`, 'AI_INVALID_RESPONSE');
    return items.map(item => item.trim()).filter(Boolean);
  };
  return { reportDate: value.reportDate || null, shift: value.shift || null, totalSales: nullableNumber(value.totalSales ?? null, 1_000_000_000, 'total sales', { decimalPlaces: 2 }), products, handwrittenNotes: list(value.handwrittenNotes ?? [], 'notes'), warnings: list(value.warnings, 'warnings') };
}
