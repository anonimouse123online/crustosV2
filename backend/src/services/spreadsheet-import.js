import { createHash } from 'node:crypto';
import * as XLSX from 'xlsx';

const MAX_FILE_BYTES = Math.max(1024 * 1024, Math.min(100 * 1024 * 1024, Number(process.env.IMPORT_MAX_FILE_BYTES || 50 * 1024 * 1024)));
const MAX_SHEETS = Math.max(1, Math.min(500, Number(process.env.IMPORT_MAX_SHEETS || 250)));
const MAX_ROWS = Math.max(1000, Math.min(100_000, Number(process.env.IMPORT_MAX_ROWS || 50_000)));

const HEADER_ALIASES = {
  businessDate: ['business_date', 'breakdown_date', 'report_date', 'date'],
  branchName: ['branch_name', 'branch', 'store_name', 'bakery'],
  shiftType: ['shift_type', 'shift', 'period'],
  productId: ['product_id', 'sku', 'product_code'],
  productName: ['product_name', 'product', 'item_name', 'item'],
  kg: ['kg', 'weight_kg'],
  beginningQty: ['beg_qty', 'beginning_qty', 'opening_qty', 'starting_qty'],
  producedQty: ['produced_qty', 'production_qty', 'produced'],
  pullOutQty: ['pull_out_qty', 'pullout_qty', 'waste_qty'],
  deliveryReturnQty: ['delivery_return', 'delivery_out_qty', 'delivery_qty', 'returns_in_qty'],
  endingQty: ['balance_qty', 'ending_qty', 'ending_balance', 'closing_qty'],
  unitPrice: ['unit_price', 'price', 'selling_price'],
  quantitySold: ['total_qty_sold', 'quantity_sold', 'qty_sold', 'sold_qty'],
  totalAmount: ['total_amount', 'sales_amount', 'line_total'],
  remarks: ['remarks','remark','notes','note','comments','observation'],
};

const normalizeHeader = value => String(value ?? '').trim().toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
export const normalizeProductName = value => String(value ?? '').trim().toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');

function parseNumber(value, field, rowNumber, { required = false } = {}) {
  if (value === null || value === undefined || String(value).trim() === '') {
    if (required) throw new Error(`Row ${rowNumber}: ${field} is missing.`);
    return null;
  }
  const normalized = typeof value === 'number' ? value : Number(String(value).replace(/[₱,$\s]/g, '').replace(/,/g, ''));
  if (!Number.isFinite(normalized)) throw new Error(`Row ${rowNumber}: ${field} is not a valid number.`);
  return normalized;
}

function dateString(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  if (typeof value === 'number') {
    const date = XLSX.SSF.parse_date_code(value);
    if (!date) return null;
    return `${date.y}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`;
  }
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  let match = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  match = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/);
  if (match) {
    const year = match[3].length === 2 ? `20${match[3]}` : match[3];
    return `${year}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateAndShiftFromSheet(name) {
  const match = String(name).match(/^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})-(AM|PM|MORNING|NIGHT)$/i);
  if (!match) return {};
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return {
    businessDate: `${year}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`,
    shiftType: /^(AM|MORNING)$/i.test(match[4]) ? 'morning' : 'night',
  };
}

function mappedHeaders(row) {
  const normalized = row.map(normalizeHeader);
  return Object.fromEntries(Object.entries(HEADER_ALIASES).flatMap(([field, aliases]) => {
    const index = normalized.findIndex(header => aliases.includes(header));
    return index < 0 ? [] : [[field, index]];
  }));
}

function findHeader(rows, sheetName) {
  for (let index = 0; index < Math.min(rows.length, 12); index += 1) {
    const fields = mappedHeaders(rows[index] || []);
    if (fields.productName !== undefined && fields.endingQty !== undefined && fields.quantitySold !== undefined) {
      return { index, fields, headers: rows[index] };
    }
  }
  throw new Error(`Sheet “${sheetName}” does not have recognizable product movement columns.`);
}

const IMPORT_FIELDS = Object.keys(HEADER_ALIASES);
const fileKindAllowed = name => /\.(xlsx|xls|csv)$/i.test(name);
function readWorkbook(buffer, fileName, options) {
  const isCsv = /\.csv$/i.test(fileName);
  const input = isCsv ? new TextDecoder('utf-8', { fatal: true }).decode(buffer) : buffer;
  return XLSX.read(input, { ...options, type: isCsv ? 'string' : 'buffer' });
}

export function inspectShiftWorkbook(buffer, { fileName = 'workbook.xlsx' } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_FILE_BYTES || !fileKindAllowed(fileName)) throw new Error('Select a readable .xlsx, .xls, or .csv file up to 50 MB.');
  let workbook;
  try { workbook = readWorkbook(buffer, fileName, { cellDates: false, cellFormula: true, sheetRows: 100 }); }
  catch { throw new Error('The selected file is not a readable spreadsheet.'); }
  if (!workbook.SheetNames.length || workbook.SheetNames.length > MAX_SHEETS) throw new Error('The workbook must contain between 1 and 250 sheets.');
  return workbook.SheetNames.map(name => {
    const sheet = workbook.Sheets[name];
    const matrix = matrixWithMergedValues(sheet, XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, blankrows: false }));
    const candidates = matrix.slice(0, 20).map((row, index) => ({ row: index + 1, headers: row.map((value, column) => ({ column, value: String(value ?? '').trim() })).filter(cell => cell.value).slice(0, 80) }))
      .sort((a, b) => mappedHeaders(b.headers.map(cell => cell.value)).length - mappedHeaders(a.headers.map(cell => cell.value)).length).slice(0, 5);
    return { name, rowCount: Math.max(0, (sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).e.r + 1 : matrix.length)),
      mergedRanges: (sheet['!merges'] || []).slice(0, 100).map(range => XLSX.utils.encode_range(range)), headerCandidates: candidates,
      sampleRows: matrix.slice(0, 20).filter(row => row.some(value => value != null && String(value).trim())).slice(0, 8).map(row => row.slice(0, 24).map(value => String(value ?? '').slice(0, 120))) };
  });
}

export function shiftWorkbookLayoutHash(buffer, { fileName = 'workbook.xlsx' } = {}) {
  const inspection = inspectShiftWorkbook(buffer, { fileName });
  // Keep the signature independent of dates, product values, sheet ordering, and sheet names.
  // Those values change between periods; header positions, labels, and merged-cell geometry
  // describe the reusable workbook layout.
  const structure = inspection.map(sheet => {
    const candidate = [...sheet.headerCandidates].sort((a, b) =>
      mappedHeaders(b.headers.map(cell => cell.value)).length - mappedHeaders(a.headers.map(cell => cell.value)).length,
    )[0];
    return {
      headerRow: candidate?.row ?? null,
      headers: (candidate?.headers || []).map(cell => [cell.column, normalizeHeader(cell.value)]),
      mergedRanges: sheet.mergedRanges.map(range => range.replace(/\d+/g, '#')).sort(),
    };
  }).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return createHash('sha256').update(JSON.stringify(structure)).digest('hex');
}

function readCell(row, index) { return index === undefined ? null : row[index] ?? null; }

function matrixWithMergedValues(sheet, matrix) {
  for (const range of sheet['!merges'] || []) {
    const source = matrix[range.s.r]?.[range.s.c];
    if (source == null || String(source).trim() === '') continue;
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      matrix[r] ||= [];
      for (let c = range.s.c; c <= range.e.c; c += 1) if (matrix[r][c] == null || String(matrix[r][c]).trim() === '') matrix[r][c] = source;
    }
  }
  return matrix;
}

export function parseShiftWorkbook(buffer, { fileName = 'workbook.xlsx', branchName, headerMapping = {}, sheetMetadata = {} } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Select a non-empty Excel workbook.');
  if (buffer.length > MAX_FILE_BYTES) throw new Error('Excel workbooks must be 15 MB or smaller.');
  if (!fileKindAllowed(fileName)) throw new Error('Only .xlsx, .xls, and .csv spreadsheets are supported.');
  let workbook;
  // Keep Excel date cells as serials so the server timezone cannot shift a Manila business date.
  try { workbook = readWorkbook(buffer, fileName, { cellDates: false, cellFormula: true, cellNF: true }); }
  catch { throw new Error('The selected file is not a readable .xlsx workbook.'); }
  if (!workbook.SheetNames.length || workbook.SheetNames.length > MAX_SHEETS) throw new Error('The workbook must contain between 1 and 100 sheets.');

  const rows = [];
  const sheetSummaries = [];
  const mappedSheetNames = new Set(Object.keys(headerMapping));
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = matrixWithMergedValues(sheet, XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, blankrows: false }));
    let header;
    const mapped = headerMapping[sheetName];
    if (mapped?.skip === true || (mappedSheetNames.size > 0 && !mapped)) continue;
    if (mapped && Number.isInteger(mapped.headerRow) && mapped.fields && Object.keys(mapped.fields).every(field => IMPORT_FIELDS.includes(field))) {
      const rowIndex = mapped.headerRow - 1;
      if (rowIndex < 0 || rowIndex >= matrix.length) throw new Error(`Workbook mapping for sheet ${sheetName} references a missing header row.`);
      const fields = Object.fromEntries(Object.entries(mapped.fields).map(([field, column]) => {
        if (!Number.isInteger(column) || column < 0 || column >= (matrix[rowIndex]?.length || 0)) throw new Error(`Workbook mapping for sheet ${sheetName} references an invalid column.`);
        return [field, column];
      }));
      for (const field of ['productName', 'endingQty', 'quantitySold', 'unitPrice', 'totalAmount']) {
        if (!Number.isInteger(fields[field])) throw new Error(`Workbook mapping for sheet ${sheetName} must include ${field}.`);
      }
      header = { index: rowIndex, fields, headers: matrix[rowIndex] };
    } else header = findHeader(matrix, sheetName);
    const fromName = dateAndShiftFromSheet(sheetName);
    const inferred = sheetMetadata[sheetName] || {};
    let accepted = 0;
    for (let index = header.index + 1; index < matrix.length; index += 1) {
      const cells = matrix[index] || [];
      if (!cells.some(value => value !== null && value !== undefined && String(value).trim() !== '')) continue;
      const productName = String(readCell(cells, header.fields.productName) ?? '').trim();
      if (rows.length >= MAX_ROWS) throw new Error(`The workbook exceeds the ${MAX_ROWS.toLocaleString()} row import limit.`);
      const sourceRow = index + 1;
      const rowDate = dateString(readCell(cells, header.fields.businessDate)) || fromName.businessDate || inferred.businessDate || null;
      const rawShift = String(readCell(cells, header.fields.shiftType) ?? '').trim().toLowerCase();
      const shiftType = rawShift === 'morning' || rawShift === 'am' ? 'morning'
        : rawShift === 'night' || rawShift === 'pm' ? 'night' : fromName.shiftType || inferred.shiftType || null;
      const sourceBranch = String(readCell(cells, header.fields.branchName) ?? branchName ?? '').trim();
      if (branchName && sourceBranch && normalizeProductName(sourceBranch) !== normalizeProductName(branchName)) {
        throw new Error(`Sheet “${sheetName}”, row ${sourceRow}: branch “${sourceBranch}” does not match selected branch “${branchName}”.`);
      }
      const validationIssues = [];
      if (!rowDate) validationIssues.push({ code: 'MISSING_BUSINESS_DATE', field: 'businessDate', message: 'Business date is missing or could not be interpreted from the workbook.' });
      else if (!isValidIsoDate(rowDate)) validationIssues.push({ code: 'INVALID_BUSINESS_DATE', field: 'businessDate', message: 'Business date is not a valid calendar date.' });
      if (!shiftType) validationIssues.push({ code: 'MISSING_SHIFT_TYPE', field: 'shiftType', message: 'Shift is missing or could not be interpreted from the workbook.' });
      if (!productName) validationIssues.push({ code: 'MISSING_PRODUCT_NAME', field: 'productName', message: 'Product name is blank in the source workbook.' });
      const readNumber = (field, label, { whole = false } = {}) => {
        const raw = readCell(cells, header.fields[field]);
        if (raw === null || raw === undefined || String(raw).trim() === '') {
          validationIssues.push({ code: 'MISSING_SOURCE_QUANTITY', field, message: `${label} is blank in the source workbook.` });
          return null;
        }
        let value;
        try { value = parseNumber(raw, label, sourceRow); }
        catch {
          validationIssues.push({ code: 'INVALID_SOURCE_QUANTITY', field, message: `${label} is not a valid number in the source workbook.` });
          return null;
        }
        if (value < 0 || (whole && !Number.isInteger(value))) {
          validationIssues.push({ code: 'INVALID_SOURCE_QUANTITY', field, message: `${label} must be a nonnegative${whole ? ' whole-number' : ''} value.` });
        }
        return value;
      };
      const beginningQty = readNumber('beginningQty', 'beginning quantity', { whole: true });
      const producedQty = readNumber('producedQty', 'produced quantity', { whole: true });
      const pullOutQty = readNumber('pullOutQty', 'pull-out quantity', { whole: true });
      const deliveryReturnQty = readNumber('deliveryReturnQty', 'delivery/return quantity', { whole: true });
      const endingQty = readNumber('endingQty', 'ending quantity', { whole: true });
      const quantitySold = readNumber('quantitySold', 'quantity sold', { whole: true });
      const unitPrice = readNumber('unitPrice', 'unit price');
      const totalAmount = readNumber('totalAmount', 'total amount');
      let kgValue = null;
      const rawKg = readCell(cells, header.fields.kg);
      if (rawKg !== null && rawKg !== undefined && String(rawKg).trim() !== '') {
        try { kgValue = parseNumber(rawKg, 'kg', sourceRow); }
        catch { validationIssues.push({ code: 'INVALID_SOURCE_QUANTITY', field: 'kg', message: 'Weight is not a valid number in the source workbook.' }); }
        if (Number.isFinite(kgValue) && kgValue < 0) validationIssues.push({ code: 'INVALID_SOURCE_QUANTITY', field: 'kg', message: 'Weight must be nonnegative.' });
      }
      const cellRef = field => header.fields[field] === undefined ? null : XLSX.utils.encode_cell({ r: index, c: header.fields[field] });
      rows.push({
        sourceSheet: sheetName, sourceRow, businessDate: rowDate, shiftType, branchName: sourceBranch || branchName || null,
        productId: String(readCell(cells, header.fields.productId) ?? '').trim() || null,
        productName, productKey: normalizeProductName(productName), kg: kgValue,
        beginningQty, producedQty, pullOutQty, deliveryReturnQty, endingQty, quantitySold, unitPrice, totalAmount, validationIssues,
        unit: kgValue != null && kgValue > 0 ? 'kg' : 'piece',
        remarks: String(readCell(cells,header.fields.remarks)??'').trim()||null,
        sourceCells: Object.fromEntries(['businessDate','branchName','shiftType','productName','kg','beginningQty','producedQty','pullOutQty','deliveryReturnQty','endingQty','quantitySold','unitPrice','totalAmount','remarks'].map(field => [field, cellRef(field)])),
        originalValues: { ...Object.fromEntries(Object.entries(header.fields).map(([field, column]) => [field, readCell(cells, column)])), formulas: Object.fromEntries(Object.entries(header.fields).flatMap(([field, column]) => { const formula = workbook.Sheets[sheetName][cellRef(field)]?.f; return formula ? [[field, formula]] : []; })) },
        originalColumns: (header.headers || []).map((value, column) => {
          const ref = XLSX.utils.encode_cell({ r: index, c: column });
          const cell = workbook.Sheets[sheetName][ref];
          return { column, header: String(value ?? ''), value: readCell(cells, column), cellRef: ref, ...(cell?.f ? { formula: cell.f } : {}), ...(cell?.z ? { numberFormat: cell.z } : {}) };
        }),
        sourceFormats: Object.fromEntries(Object.entries(header.fields).flatMap(([field]) => { const format = workbook.Sheets[sheetName][cellRef(field)]?.z; return format ? [[field, format]] : []; })),
        amountMatches: totalAmount != null && quantitySold != null && unitPrice != null && Math.abs(totalAmount - quantitySold * unitPrice) <= 0.011,
        movementMatchesWithoutDeliveryReturn: [beginningQty, producedQty, pullOutQty, deliveryReturnQty, endingQty, quantitySold].every(Number.isFinite)
          && deliveryReturnQty === 0 && beginningQty + producedQty - pullOutQty - endingQty - quantitySold === 0,
      });
      accepted += 1;
    }
    sheetSummaries.push({ name: sheetName, headerRow: header.index + 1, sourceRows: accepted, headers: header.headers.map(value => String(value ?? '').trim()).filter(Boolean) });
  }
  if (!rows.length) throw new Error('No product movement rows were found in the workbook.');
  const contentHash = createHash('sha256').update(buffer).digest('hex');
  return { fileName, contentHash, sheetSummaries, rows };
}

export function buildShiftWorkbookPlan(parsed, { branchId, branchName, products = [] } = {}) {
  const matchingProducts = new Map();
  for (const product of products) {
    const key = normalizeProductName(product.name);
    matchingProducts.set(key, [...(matchingProducts.get(key) || []), product]);
  }
  const shifts = new Map();
  const newProducts = new Map();
  const matchedProducts = new Map();
  const plannedRows = [];
  const warnings = [];
  for (const row of parsed.rows) {
    const candidates = row.productKey ? matchingProducts.get(row.productKey) || [] : [];
    const exactBranch = candidates.filter(product => product.branchId === branchId);
    const shared = candidates.filter(product => product.branchId == null);
    const matches = exactBranch.length ? exactBranch : shared;
    const nameMatch = matches.length === 1 ? matches[0] : null;
    const explicit = row.productId ? products.find(product=>product.id===row.productId
      && (normalizeProductName(product.name)===row.productKey || Boolean(row.corrections?.productId))
      && (product.branchId===branchId||product.branchId==null)) : null;
    const selectedMatch = explicit || nameMatch;
    const matching = explicit || nameMatch ? 'existing' : matches.length > 1 ? 'ambiguous' : 'new';
    const movementInputsComplete = [row.beginningQty,row.producedQty,row.pullOutQty,row.deliveryReturnQty,row.endingQty,row.quantitySold].every(Number.isFinite);
    const movementMatches = !movementInputsComplete ? false : row.deliveryReturnQty===0
      ? row.movementMatchesWithoutDeliveryReturn
      : row.deliveryReturnDisposition==='returns_in'
        ? row.beginningQty+row.producedQty+row.deliveryReturnQty-row.pullOutQty-row.endingQty-row.quantitySold===0
        : row.deliveryReturnDisposition==='delivery_out'
          ? row.beginningQty+row.producedQty-row.pullOutQty-row.deliveryReturnQty-row.endingQty-row.quantitySold===0
          : row.deliveryReturnDisposition==='exclude_from_stock_reconciliation';
    const enriched = { ...row, movementMatches, productId: selectedMatch?.id || null, productMatch: matching, matchedProductName: selectedMatch?.name || null };
    plannedRows.push(enriched);
    if (matching === 'ambiguous') warnings.push({ code: 'AMBIGUOUS_PRODUCT', sheet: row.sourceSheet, row: row.sourceRow, product: row.productName, candidateIds: matches.map(product => product.id) });
    if (!row.productName) warnings.push({ code: 'MISSING_PRODUCT_NAME', field: 'productName', sheet: row.sourceSheet, row: row.sourceRow });
    if (!row.businessDate) warnings.push({ code: 'MISSING_BUSINESS_DATE', field: 'businessDate', sheet: row.sourceSheet, row: row.sourceRow });
    else if (!isValidIsoDate(row.businessDate)) warnings.push({ code: 'INVALID_BUSINESS_DATE', field: 'businessDate', sheet: row.sourceSheet, row: row.sourceRow });
    if (!row.shiftType) warnings.push({ code: 'MISSING_SHIFT_TYPE', field: 'shiftType', sheet: row.sourceSheet, row: row.sourceRow });
    for (const issue of row.validationIssues || []) warnings.push({ ...issue, sheet: row.sourceSheet, row: row.sourceRow, product: row.productName });
    if (row.totalAmount == null) warnings.push({ code: 'LINE_AMOUNT_MISSING', sheet: row.sourceSheet, row: row.sourceRow, product: row.productName });
    else if (!row.amountMatches && row.quantitySold != null && row.unitPrice != null) warnings.push({ code: 'LINE_AMOUNT_MISMATCH', sheet: row.sourceSheet, row: row.sourceRow, product: row.productName });
    if (row.deliveryReturnQty>0&&!row.deliveryReturnDisposition) warnings.push({ code: 'DELIVERY_RETURN_REVIEW', sheet: row.sourceSheet, row: row.sourceRow, product: row.productName, quantity: row.deliveryReturnQty });
    else if (!movementMatches) warnings.push({ code: 'INVENTORY_MOVEMENT_MISMATCH', sheet: row.sourceSheet, row: row.sourceRow, product: row.productName });
    if (matching === 'new' && row.productKey) {
      const current = newProducts.get(row.productKey) || { name: row.productName, unit: row.unit, prices: new Set(), rows: 0 };
      if (Number.isFinite(row.unitPrice) && row.unitPrice >= 0) current.prices.add(row.unitPrice.toFixed(2)); current.rows += 1; newProducts.set(row.productKey, current);
    }
    if(selectedMatch){const current=matchedProducts.get(selectedMatch.id)||{id:selectedMatch.id,name:selectedMatch.name,branchId:selectedMatch.branchId,rows:0};current.rows+=1;matchedProducts.set(selectedMatch.id,current);}
    if (!isValidIsoDate(row.businessDate) || !['morning', 'night'].includes(row.shiftType)) continue;
    const key = `${row.businessDate}:${row.shiftType}`;
    const shift = shifts.get(key) || { businessDate: row.businessDate, shiftType: row.shiftType, rowCount: 0, productRows: [], productKeys: new Set(), salesTotal: 0, salesAmountsComplete: true, calculatedSalesTotal: 0, quantitySoldTotal: 0 };
    if (shift.productKeys.has(row.productKey)) warnings.push({ code: 'DUPLICATE_PRODUCT_IN_SHIFT', sheet: row.sourceSheet, row: row.sourceRow, product: row.productName });
    shift.productKeys.add(row.productKey); shift.rowCount += 1; shift.productRows.push(enriched); if (row.totalAmount == null) shift.salesAmountsComplete = false; else shift.salesTotal += row.totalAmount;
    if (Number.isFinite(row.quantitySold) && Number.isFinite(row.unitPrice)) shift.calculatedSalesTotal += row.quantitySold * row.unitPrice;
    if (Number.isFinite(row.quantitySold)) shift.quantitySoldTotal += row.quantitySold;
    shifts.set(key, shift);
  }
  const proposedProducts = [...newProducts.values()].map(product => ({
    name: product.name, branchId, unit: product.unit, status: 'active',
    sellingPrice: product.prices.size === 1 ? [...product.prices][0] : null,
    observedPrices: [...product.prices].sort(), rows: product.rows,
    requiresPriceReview: product.prices.size !== 1,
  }));
  for (const product of proposedProducts) if (product.requiresPriceReview) warnings.push({ code: 'PRODUCT_PRICE_VARIANCE', product: product.name, prices: product.observedPrices });
  const shiftPlans = [...shifts.values()].map(({ productKeys, ...shift }) => ({
    ...shift, salesTotal: Number(shift.salesTotal.toFixed(2)), calculatedSalesTotal: Number(shift.calculatedSalesTotal.toFixed(2)), salesDifference: Number((shift.salesTotal-shift.calculatedSalesTotal).toFixed(2)), salesAmountsComplete: shift.salesAmountsComplete, missingSalesAmountCount:shift.productRows.filter(row=>row.totalAmount==null).length, reviewCount:shift.productRows.filter(row=>!row.amountMatches||!row.movementMatches).length,
    branchId, branchName, statusAfterImport: 'draft', paymentTotals: 'not present in workbook; must be entered before submission',
    inventoryBreakdownRows: shift.rowCount,
  }));
  const dates = [...new Set(parsed.rows.map(row => row.businessDate).filter(isValidIsoDate))].sort();
  return {
    source: { fileName: parsed.fileName, sha256: parsed.contentHash, branchId, branchName, sheetCount: parsed.sheetSummaries.length, sourceRowCount: parsed.rows.length, dateRange: { from: dates[0], to: dates.at(-1), distinctDays: dates.length } },
    sheets: parsed.sheetSummaries,
    distribution: {
      products: { module: 'Products', count: proposedProducts.length, createCount:proposedProducts.length, matchedCount:matchedProducts.size, matches:[...matchedProducts.values()], records: proposedProducts },
      shiftReports: { module: 'Shift Reports', count: shiftPlans.length, records: shiftPlans },
      shiftReportProductSales: { module: 'Shift Report product lines', count: parsed.rows.length, reason: 'The workbook contains product-level movement and sales rows.' },
      salesRevenue: { module: 'Sales and revenue (report-backed)', count: parsed.rows.length, sourceTotal: Number(shiftPlans.reduce((sum,shift)=>sum+shift.salesTotal,0).toFixed(2)), reason: 'Revenue is derived from the imported Shift Report product lines only after normal report review; no POS transaction or payment record is created.' },
      inventoryBreakdowns: { module: 'Historical inventory values', count: parsed.rows.length, reason: 'Stored on the imported Shift Report lines; current inventory balances and stock movements are not changed.' },
      financialAnalytics: { module: 'Financial analytics', count: 0, reason: 'Draft reports are not approved financial history; report-derived metrics become eligible only through the existing review workflow.' },
      posSales: { module: 'POS Sales', count: 0, reason: 'The workbook contains shift totals, not individual transactions or payment methods. No POS rows will be created.' },
      purchasing: { module: 'Purchasing', count: 0, reason: 'No supplier or purchase-order data is present in the workbook.' },
      production: { module: 'Historical produced quantities', count: 0, historicalProducedQuantity:parsed.rows.every(row=>Number.isFinite(row.producedQty))?parsed.rows.reduce((sum,row)=>sum+row.producedQty,0):null, historicalValues:parsed.rows.length, reason: 'Historical produced quantities remain on the Shift Report product lines; no separate production records are created.' },
      suppliers: { module: 'Suppliers', count: 0, reason: 'The workbook does not contain source-backed supplier records.' },
      ingredientsAndRecipes: { module: 'Ingredients and recipes', count: 0, reason: 'The workbook does not contain explicit ingredient, recipe, or BOM records.' },
      expensesAndPayments: { module: 'Expenses and payments', count: 0, reason: 'No expense, cash collection, or payment breakdown facts are present in the source.' },
      forecasting: { module: 'Forecasting', count: 0, reason: 'Draft reports do not become forecast history until normal staff review and approval.' },
    },
    rows: plannedRows,
    warnings,
    writePerformed: false,
  };
}
