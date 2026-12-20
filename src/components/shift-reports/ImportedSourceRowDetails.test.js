import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let ImportedSourceRowDetails;
let getImportedSourceDisplay;

before(async () => {
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../../pages/test-router-shim.js', import.meta.url)) }] } });
  ({ default: ImportedSourceRowDetails, getImportedSourceDisplay } = await vite.ssrLoadModule('/src/components/shift-reports/ImportedSourceRowDetails.jsx'));
});

after(async () => { await vite?.close(); });

test('historical source rows render readable stock and sales values without exposing internal IDs or formulas by default', () => {
  const row = {
    productName: 'Pan de Sal', sourceSheet: 'July 29 AM', sourceRow: 22, businessDate: '2026-07-29', shiftType: 'morning',
    beginningQty: 180, producedQty: 0, pullOutQty: 0, endingQty: 33, quantitySold: 147, unitPrice: 5, totalAmount: 735, kg: 0.05,
    productId: null, sourceCells: { productName: 'A22', totalAmount: 'L22' },
    originalValues: { beginningQty: 180, producedQty: 0, endingQty: 33, quantitySold: 147, unitPrice: 5, totalAmount: 700, productId: null, formulas: { totalAmount: 'J22*K22' } },
    corrections: { totalAmount: { original: 700, corrected: 735 } },
  };
  const html = renderToStaticMarkup(React.createElement(ImportedSourceRowDetails, { row }));
  assert.match(html, /Pan de Sal/);
  assert.match(html, /Beginning Stock/);
  assert.match(html, /Newly Produced/);
  assert.match(html, /Quantity Sold/);
  assert.match(html, /₱/);
  assert.match(html, /Jul 29, 2026/);
  assert.match(html, /View source formulas/);
  assert.match(html, /Quantity Sold = Available Stock - Ending Stock/);
  assert.doesNotMatch(html, /productId|product_id/);
  assert.ok(html.indexOf('View source formulas') < html.indexOf('J22*K22'), 'raw formula stays inside the collapsed source-formula disclosure');
  assert.match(html, /md:grid-cols-2/);
});

test('missing and negative values remain distinct and are displayed rather than coerced to zero', () => {
  const display = getImportedSourceDisplay({
    product_name: 'Test item', source_sheet: 'Sheet A', source_row: 8,
    original_values: { beginning_qty: -2, produced_qty: null, unit_price: null },
    corrections: {},
  });
  assert.equal(display.productName, 'Test item');
  assert.equal(display.values.find(item => item.key === 'beginningQty').value, -2);
  assert.equal(display.values.find(item => item.key === 'producedQty').value, null);
  assert.equal(display.corrections.length, 0);
  const html = renderToStaticMarkup(React.createElement(ImportedSourceRowDetails, { row: { product_name: 'Test item', source_sheet: 'Sheet A', source_row: 8, original_values: { beginning_qty: -2, produced_qty: null, unit_price: null }, corrections: {} } }));
  assert.match(html, /-2/);
  assert.match(html, /Not recorded/);
  assert.match(html, /No corrections/);
});

test('corrections preserve original and corrected values with readable labels', () => {
  const display = getImportedSourceDisplay({
    productName: 'Ensaymada', sourceSheet: 'Night', sourceRow: 12,
    originalValues: { quantitySold: 2, totalAmount: 90 },
    corrections: { quantitySold: { original: 2, corrected: 3 }, totalAmount: { original: 90, corrected: 135 } },
  });
  assert.deepEqual(display.corrections.map(item => [item.label, item.original, item.corrected]), [
    ['Quantity Sold', '2', '3'], ['Total Sales', '₱90.00', '₱135.00'],
  ]);
});
