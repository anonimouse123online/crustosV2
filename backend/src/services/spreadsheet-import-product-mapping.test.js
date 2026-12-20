import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSpreadsheetImportProducts } from './spreadsheet-import-product-mapping.js';
import { buildShiftWorkbookPlan } from './spreadsheet-import.js';

const baseRow = (overrides = {}) => ({
  sourceSheet: '8-1-26-AM',
  sourceRow: 2,
  sourceRowId: 'row-1',
  productName: 'Cheese Roll',
  productKey: 'cheese roll',
  productId: null,
  productMatch: 'new',
  originalValues: { productName: 'Cheese Roll', productId: null },
  sourceCells: { productId: 'A2' },
  ...overrides,
});

const localProduct = (overrides = {}) => ({ id: 'local-1', name: 'Cheese-Roll', branchId: 'branch-1', sku: 'CR-01', barcode: '1001', ...overrides });

test('auto-maps an unambiguous normalized name and preserves original source values', () => {
  const source = baseRow({ productName: '  cheese_roll  ', productKey: 'cheese roll' });
  const result = mapSpreadsheetImportProducts({ rows: [source], products: [localProduct()], branchId: 'branch-1', reviewerId: 'reviewer-1', reviewerName: 'Reviewer' });

  assert.equal(result.nameMappedRows, 1);
  assert.equal(result.rows[0].productId, 'local-1');
  assert.equal(result.rows[0].productName, '  cheese_roll  ');
  assert.equal(result.rows[0].originalValues.productName, 'Cheese Roll');
  assert.equal(result.rows[0].corrections.productId.original, null);
  assert.equal(result.rows[0].corrections.productId.method, 'normalized_name');
  assert.equal(result.rows[0].matchedProductName, 'Cheese-Roll');
});

test('an exact catalog identifier wins even when the source name differs', () => {
  const source = baseRow({ productId: 'CR-01' });
  const result = mapSpreadsheetImportProducts({ rows: [source], products: [localProduct()], branchId: 'branch-1' });

  assert.equal(result.identifierMappedRows, 1);
  assert.equal(result.rows[0].productId, 'local-1');
  assert.equal(result.rows[0].corrections.productId.original, 'CR-01');
});

test('branch-local match takes precedence over an identically named shared product', () => {
  const result = mapSpreadsheetImportProducts({
    rows: [baseRow()],
    products: [localProduct(), localProduct({ id: 'shared-1', name: 'Cheese Roll', branchId: null })],
    branchId: 'branch-1',
  });

  assert.equal(result.rows[0].productId, 'local-1');
  assert.equal(result.nameMappedRows, 1);
});

test('ambiguous names stay unmapped and pending for later review', () => {
  const result = mapSpreadsheetImportProducts({
    rows: [baseRow()],
    products: [localProduct({ id: 'local-1' }), localProduct({ id: 'local-2' })],
    branchId: 'branch-1',
  });

  assert.equal(result.ambiguousRows, 1);
  assert.equal(result.rows[0].productId, null);
  assert.equal(result.rows[0].productMatch, 'new');
});

test('one manual recurring-name mapping covers all equivalent unresolved rows without replacing an existing mapping', () => {
  const rows = [
    baseRow({ sourceRowId: 'row-1', productName: 'Cheese Roll' }),
    baseRow({ sourceRow: 3, sourceRowId: 'row-2', productName: 'cheese_roll' }),
    baseRow({ sourceRow: 4, sourceRowId: 'row-3', productId: 'local-existing', productMatch: 'existing' }),
  ];
  const result = mapSpreadsheetImportProducts({
    rows,
    products: [localProduct({ name: 'Cheesy Bun' }), { id: 'local-existing', name: 'Other Bun', branchId: 'branch-1' }],
    branchId: 'branch-1',
    mappings: [{ sourceName: 'Cheese Roll', productId: 'local-1' }],
    autoMatchUnambiguous: false,
  });

  assert.equal(result.manuallyMappedRows, 2);
  assert.equal(result.unchangedMappedRows, 1);
  assert.equal(result.rows[0].productId, 'local-1');
  assert.equal(result.rows[1].productId, 'local-1');
  assert.equal(result.rows[2].productId, 'local-existing');
  assert.equal(result.mappings[0].rowCount, 2);
});

test('manual mappings reject catalog products outside the supplied active branch catalog', () => {
  assert.throws(() => mapSpreadsheetImportProducts({
    rows: [baseRow()],
    products: [localProduct()],
    branchId: 'branch-1',
    mappings: [{ sourceName: 'Cheese Roll', productId: 'missing' }],
  }), { code: 'IMPORT_PRODUCT_MAPPING_INVALID' });
});

test('workbook planning retains an authorized manual mapping when the source alias differs from the catalog name', () => {
  const products = [localProduct({ name: 'Cheesy Bun' })];
  const mapped = mapSpreadsheetImportProducts({
    rows: [baseRow()],
    products,
    branchId: 'branch-1',
    mappings: [{ sourceName: 'Cheese Roll', productId: 'local-1' }],
    autoMatchUnambiguous: false,
  });
  const plan = buildShiftWorkbookPlan({ fileName: 'historical.xlsx', contentHash: 'hash', sheetSummaries: [], rows: mapped.rows }, { branchId: 'branch-1', branchName: 'Branch 1', products });

  assert.equal(plan.rows[0].productId, 'local-1');
  assert.equal(plan.rows[0].productMatch, 'existing');
  assert.equal(plan.rows[0].productName, 'Cheese Roll');
});
