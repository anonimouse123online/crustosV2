import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let Summary;
before(async () => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: () => ({ matches: false, media: '', onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) } });
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../../pages/test-router-shim.js', import.meta.url)) }] } });
  ({ default: Summary } = await vite.ssrLoadModule('/src/components/shift-reports/ImportedRecordsSummary.jsx'));
});
after(async () => { await vite?.close(); delete globalThis.window; });

test('confirmed persisted job shows both module destinations and actual counts', () => {
  const html = renderToString(React.createElement(Summary, { job: { id: 'job-1', status: 'confirmed', source_row_count: 182 }, records: { job_id: 'job-1', status: 'confirmed', source_file_name: 'JULY-2026.xlsx', products: Array.from({ length: 43 }, (_, i) => ({ id: `p${i}` })), reports: Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, product_line_count: i < 5 ? 30 : 32 })) } }));
  assert.match(html, /View Imported Records/);
  assert.match(html, /View Imported Products/);
  assert.match(html, /View Imported Shift Reports/);
  assert.match(html, /JULY-2026.xlsx/);
  assert.match(html, /43<!-- --> saved products/);
  assert.match(html, /6<!-- --> saved draft Shift Reports/);
  assert.match(html, /href="\/inventory\/products\?importJobId=job-1"/);
  assert.match(html, /href="\/shift-reports\?importJobId=job-1"/);
});

test('preview-only, failed, or mismatched jobs do not show navigation actions', () => {
  for (const status of ['review_ready', 'mapping_required', 'failed']) {
    const html = renderToString(React.createElement(Summary, { job: { id: 'job-1', status }, records: { job_id: 'job-1', status: 'confirmed', products: [], reports: [] } }));
    assert.doesNotMatch(html, /View Imported Records/);
  }
  const mismatched = renderToString(React.createElement(Summary, { job: { id: 'job-1', status: 'confirmed' }, records: { job_id: 'another-job', status: 'confirmed', products: [], reports: [] } }));
  assert.doesNotMatch(mismatched, /View Imported Records/);
});
