import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { buildShiftWorkbookPlan, inspectShiftWorkbook, parseShiftWorkbook } from './spreadsheet-import.js';

const headers = ['breakdown_date','branch_id','branch_name','shift','product_id','product_name','kg','beg_qty','produced_qty','pull_out_qty','Delivery_return','balance_qty','unit_price','total_qty_sold','total_amount'];
function makeWorkbook(rows, name = '7-29-26-AM', columns = headers) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([columns, ...rows]), name);
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

test('parses spreadsheet-style shift sheets and safely plans module distribution without writing', () => {
  const buffer = makeWorkbook([
    [46232, 2, 'Biasong', 'Morning', null, 'Star Bread', null, 5, 2, 1, 0, 4, 5, 2, 10],
    [46232, 2, 'Biasong', 'Morning', null, 'Elorde', null, 0, 5, 0, 0, 2, 5, 3, 15],
  ]);
  const parsed = parseShiftWorkbook(buffer, { fileName: 'JULY-2026.xlsx', branchName: 'Biasong' });
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].businessDate, '2026-07-29');
  assert.equal(parsed.rows[0].shiftType, 'morning');
  assert.equal(parsed.rows[0].movementMatchesWithoutDeliveryReturn, true);
  const plan = buildShiftWorkbookPlan(parsed, { branchId: 'biasong-id', branchName: 'Biasong', products: [] });
  assert.equal(plan.source.sourceRowCount, 2);
  assert.equal(plan.distribution.products.count, 2);
  assert.equal(plan.distribution.shiftReports.count, 1);
  assert.equal(plan.distribution.shiftReports.records[0].statusAfterImport, 'draft');
  assert.equal(plan.distribution.inventoryBreakdowns.count, 2);
  assert.equal(plan.distribution.posSales.count, 0);
  assert.equal(plan.writePerformed, false);
});

test('flags ambiguous delivery or return movements and price inconsistencies for staff review', () => {
  const parsed = parseShiftWorkbook(makeWorkbook([
    [46232, 2, 'Biasong', 'AM', null, 'Star Bread', null, 5, 2, 1, 1, 4, 5, 1, 5],
    [46232, 2, 'Biasong', 'AM', null, 'Star Bread', null, 4, 2, 0, 0, 2, 6, 4, 24],
  ]), { branchName: 'Biasong' });
  const plan = buildShiftWorkbookPlan(parsed, { branchId: 'biasong-id', branchName: 'Biasong' });
  assert.ok(plan.warnings.some(warning => warning.code === 'DELIVERY_RETURN_REVIEW'));
  assert.ok(plan.warnings.some(warning => warning.code === 'DUPLICATE_PRODUCT_IN_SHIFT'));
  assert.ok(plan.warnings.some(warning => warning.code === 'PRODUCT_PRICE_VARIANCE'));
});

test('keeps rows with missing source sales amounts visible for explicit correction before confirmation', () => {
  const parsed = parseShiftWorkbook(makeWorkbook([
    [46232, 2, 'Biasong', 'Morning', null, 'Star Bread', null, 5, 2, 1, 0, 4, 5, 2, null],
  ]), { fileName: 'august.xlsx', branchName: 'Biasong' });
  assert.equal(parsed.rows[0].totalAmount, null);
  assert.equal(parsed.rows[0].amountMatches, false);
  const plan = buildShiftWorkbookPlan(parsed, { branchId: 'biasong-id', branchName: 'Biasong' });
  assert.ok(plan.warnings.some(warning => warning.code === 'LINE_AMOUNT_MISSING'));
  assert.equal(plan.distribution.shiftReports.records[0].reviewCount, 1);
});

test('blank stock and sales fields remain unknown with original source cells preserved', () => {
  const parsed = parseShiftWorkbook(makeWorkbook([
    [46232, 2, 'Biasong', 'Morning', null, 'Star Bread', null, null, 2, 1, 0, 4, 5, 2, 10],
  ]), { fileName: 'different-period.xlsx', branchName: 'Biasong' });
  const row = parsed.rows[0];
  assert.equal(row.beginningQty, null);
  assert.equal(row.originalValues.beginningQty, null);
  assert.equal(row.sourceCells.beginningQty, 'H2');
  assert.equal(row.originalValues.kg, null);
  assert.equal(row.sourceCells.kg, 'G2');
  assert.ok(row.validationIssues.some(issue => issue.field === 'beginningQty' && issue.code === 'MISSING_SOURCE_QUANTITY'));
  const plan = buildShiftWorkbookPlan(parsed, { branchId: 'biasong-id', branchName: 'Biasong' });
  assert.equal(plan.distribution.production.historicalProducedQuantity, 2);
  assert.ok(plan.warnings.some(warning => warning.code === 'MISSING_SOURCE_QUANTITY' && warning.row === 2));
  assert.equal(plan.distribution.shiftReports.records[0].salesAmountsComplete, true);
});

test('malformed or negative quantities are preserved as validation issues, not zeroes', () => {
  const parsed = parseShiftWorkbook(makeWorkbook([
    [46232, 2, 'Biasong', 'Night', null, 'Bread', null, 'unknown', 2, 1, 0, 4, 5, 2, 10],
    [46232, 2, 'Biasong', 'Night', null, 'Roll', null, -1, 2, 1, 0, 4, 5, 2, 10],
  ]), { fileName: 'custom-layout-period.xlsx', branchName: 'Biasong' });
  assert.equal(parsed.rows[0].beginningQty, null);
  assert.equal(parsed.rows[0].originalValues.beginningQty, 'unknown');
  assert.equal(parsed.rows[1].beginningQty, -1);
  assert.ok(parsed.rows.flatMap(row => row.validationIssues).filter(issue => issue.field === 'beginningQty').length === 2);
  const plan = buildShiftWorkbookPlan(parsed, { branchId: 'branch-b', branchName: 'Biasong' });
  assert.equal(plan.distribution.production.historicalProducedQuantity, 4);
  assert.ok(plan.warnings.some(warning => warning.code === 'INVALID_SOURCE_QUANTITY'));
});

test('refuses branch mismatches and unknown workbook structures', () => {
  assert.throws(() => parseShiftWorkbook(makeWorkbook([[46232, 2, 'Downtown', 'AM', null, 'Bread', null, 0, 1, 0, 0, 1, 5, 0, 0]]), { branchName: 'Biasong' }), /does not match selected branch/);
  assert.throws(() => parseShiftWorkbook(makeWorkbook([['x','y']], 'Sheet1', ['foo','bar']), { branchName: 'Biasong' }), /recognizable product movement columns/);
  assert.throws(() => parseShiftWorkbook(Buffer.from('data'), { fileName: 'july.ods' }), /Only \.xlsx, \.xls, and \.csv/);
});

test('accepts CSV and legacy XLS, inspects merged layouts, and preserves exact source cells', () => {
  const csv = Buffer.from(`${headers.join(',')}\n2026-07-29,11,Biasong,AM,,Star Bread,,5,2,1,0,4,5,2,10`);
  const parsedCsv = parseShiftWorkbook(csv, { fileName: 'july.csv', branchName: 'Biasong' });
  assert.equal(parsedCsv.rows[0].sourceCells.productName, 'F2');
  assert.equal(parsedCsv.rows[0].originalValues.totalAmount, 10);
  const workbook = XLSX.read(makeWorkbook([[46232, 11, 'Biasong', 'AM', null, 'Star Bread', null, 5, 2, 1, 0, 4, 5, 2, 10]]), { type: 'buffer' });
  const xls = XLSX.write(workbook, { type: 'buffer', bookType: 'xls' });
  assert.equal(parseShiftWorkbook(xls, { fileName: 'july.xls', branchName: 'Biasong' }).rows.length, 1);
  assert.equal(inspectShiftWorkbook(makeWorkbook([[46232, 11, 'Biasong', 'AM', null, 'Star Bread', null, 5, 2, 1, 0, 4, 5, 2, 10]])).length, 1);
});

test('preserves UTF-8 Filipino product names and parses peso-formatted imported values', () => {
  const csv = Buffer.from(`${String.fromCharCode(0xfeff)}${headers.join(',')}\n2026-07-29,11,Biasong,AM,,Pandesal ni Aling Ñora,,5,2,1,0,4,₱5.00,2,₱10.00`, 'utf8');
  const parsed = parseShiftWorkbook(csv, { fileName: 'filipino-products.csv', branchName: 'Biasong' });
  assert.equal(parsed.rows[0].productName, 'Pandesal ni Aling Ñora');
  assert.equal(parsed.rows[0].originalValues.productName, 'Pandesal ni Aling Ñora');
  assert.equal(parsed.rows[0].unitPrice, 5);
  assert.equal(parsed.rows[0].totalAmount, 10);
  assert.ok(inspectShiftWorkbook(csv, { fileName: 'filipino-products.csv' })[0].sampleRows.flat().includes('Pandesal ni Aling Ñora'));
});

test('interprets date-typed Excel cells as Asia/Manila business dates without UTC day shifts', () => {
  const parsed = parseShiftWorkbook(makeWorkbook([[new Date('2026-07-28T16:00:00.000Z'), 11, 'Biasong', 'AM', null, 'Bread', null, 1, 0, 0, 0, 1, 5, 0, 0]]), { branchName:'Biasong' });
  assert.equal(parsed.rows[0].businessDate,'2026-07-29');
});

test('retains source records with missing dates, shifts, or product labels for later review', () => {
  const columns=['business_date','shift_type','product_name','beg_qty','produced_qty','pull_out_qty','delivery_return','ending_qty','unit_price','quantity_sold','total_amount'];
  const parsed=parseShiftWorkbook(makeWorkbook([
    [null,null,null,2,1,0,0,3,5,0,0],
  ],'Unknown Sheet',columns),{fileName:'unmapped-period.xlsx',branchName:'Biasong'});
  assert.equal(parsed.rows.length,1,'a non-empty source line is not discarded when structural fields are missing');
  assert.equal(parsed.rows[0].businessDate,null);
  assert.equal(parsed.rows[0].shiftType,null);
  assert.equal(parsed.rows[0].productName,'');
  assert.deepEqual(new Set(parsed.rows[0].validationIssues.map(issue=>issue.code)),new Set(['MISSING_BUSINESS_DATE','MISSING_SHIFT_TYPE','MISSING_PRODUCT_NAME']));
  assert.equal(parsed.rows[0].originalColumns.length,columns.length);
  assert.equal(parsed.rows[0].originalColumns[3].value,2);
  const plan=buildShiftWorkbookPlan(parsed,{branchId:'biasong-id',branchName:'Biasong',products:[]});
  assert.equal(plan.distribution.shiftReports.count,0,'a row without a valid date and shift cannot create a report');
  assert.ok(plan.warnings.some(warning=>warning.code==='MISSING_BUSINESS_DATE'));
});

test('applies only valid bounded AI header indexes while deterministic numeric parsing remains authoritative', () => {
  const buffer = makeWorkbook([[46232, 11, 'Biasong', 'AM', null, 'Star Bread', null, 5, 2, 1, 0, 4, 5, 2, 10]], 'Data', ['Date','Branch No','Bakery','Period','SKU','Item Label','Weight','Opening','Baked','Waste','Delivery','Balance','Price','Sold','Value']);
  const headerMapping = { Data: { headerRow: 1, fields: Object.fromEntries(Object.entries({ businessDate:0, branchName:2, shiftType:3, productId:4, productName:5, kg:6, beginningQty:7, producedQty:8, pullOutQty:9, deliveryReturnQty:10, endingQty:11, unitPrice:12, quantitySold:13, totalAmount:14 })) } };
  const parsed = parseShiftWorkbook(buffer, { fileName:'custom.xlsx', branchName:'Biasong', headerMapping });
  assert.equal(parsed.rows[0].quantitySold, 2);
  assert.equal(parsed.rows[0].totalAmount, 10);
  assert.throws(() => parseShiftWorkbook(buffer, { fileName:'custom.xlsx', branchName:'Biasong', headerMapping:{ Data:{ headerRow: 99, fields: { productName: 5 } } } }), /missing header row/);
});
