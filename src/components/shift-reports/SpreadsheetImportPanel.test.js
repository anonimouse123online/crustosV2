import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let HistoricalImportSummary;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../../pages/test-router-shim.js', import.meta.url)) }] },
  });
  ({ HistoricalImportSummary } = await vite.ssrLoadModule('/src/components/shift-reports/SpreadsheetImportPanel.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

test('historical preview exposes one import action and the requested short summary', () => {
  const html = renderToStaticMarkup(React.createElement(HistoricalImportSummary, {
    sourceRowCount: 589,
    expectedDraftReports: 14,
    pendingReviewRowCount: 588,
    detectedIssueCount: 233,
    branchName: 'North Bakery',
    onImport: () => {},
  }));
  assert.match(html, /Import Historical Records — Review Later/);
  assert.match(html, />Import Historical Records<\/button>/);
  assert.match(html, /Total source rows[\s\S]*589/);
  assert.match(html, /Expected draft reports[\s\S]*14/);
  assert.match(html, /Pending-review rows[\s\S]*588/);
  assert.match(html, /Detected issues[\s\S]*233/);
  assert.match(html, /Assigned bakery[\s\S]*North Bakery/);
  assert.match(html, /No products are created/);
  assert.match(html, /do not affect approved financial or inventory totals/);
  assert.equal((html.match(/<button\b/g) || []).length, 1, 'historical preview has one primary action');
});
