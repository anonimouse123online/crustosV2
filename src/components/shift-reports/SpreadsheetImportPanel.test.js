import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let HistoricalImportSummary;
let shouldRestoreActiveSpreadsheetJob;
let clearActiveSpreadsheetJob;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../../pages/test-router-shim.js', import.meta.url)) }] },
  });
  ({ HistoricalImportSummary, shouldRestoreActiveSpreadsheetJob, clearActiveSpreadsheetJob } = await vite.ssrLoadModule('/src/components/shift-reports/SpreadsheetImportPanel.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

test('historical preview exposes the current draft approval action and review summary', () => {
  const html = renderToStaticMarkup(React.createElement(HistoricalImportSummary, {
    sourceRowCount: 589,
    draftEligibleRowCount: 540,
    expectedDraftReports: 14,
    pendingReviewRowCount: 588,
    unresolvedFindingCount: 233,
    blockingRecordCount: 12,
    branchName: 'North Bakery',
    onImport: () => {},
  }));
  assert.match(html, /Approve All as Draft Shift Reports/);
  assert.match(html, />Approve All as Draft Shift Reports<\/button>/);
  assert.match(html, /Total source rows[\s\S]*589/);
  assert.match(html, /Rows eligible for drafts[\s\S]*540/);
  assert.match(html, /Draft reports expected[\s\S]*14/);
  assert.match(html, /Rows retained for review[\s\S]*588/);
  assert.match(html, /Unresolved findings[\s\S]*233/);
  assert.match(html, /Blocking source rows[\s\S]*12/);
  assert.match(html, /Assigned bakery[\s\S]*North Bakery/);
  assert.match(html, /No catalog products are created/);
  assert.match(html, /Draft amounts and quantities remain outside approved financial totals, current inventory, POS, and forecasting/);
  assert.equal((html.match(/<button\b/g) || []).length, 1, 'historical preview has one primary action');
});

test('only review-ready active imports can reopen automatically', () => {
  assert.equal(shouldRestoreActiveSpreadsheetJob('review_ready'), true);
  assert.equal(shouldRestoreActiveSpreadsheetJob('confirmed'), false);
  assert.equal(shouldRestoreActiveSpreadsheetJob('failed'), false);
});

test('Done Import clears only its matching active pointer and preserves other local storage', () => {
  const values = new Map([
    ['crustos_active_spreadsheet_job', 'job-a'],
    ['unrelated-setting', 'keep-me'],
  ]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    removeItem: key => values.delete(key),
  };

  assert.equal(clearActiveSpreadsheetJob('job-b', storage), false);
  assert.equal(values.get('crustos_active_spreadsheet_job'), 'job-a');
  assert.equal(clearActiveSpreadsheetJob('job-a', storage), true);
  assert.equal(values.has('crustos_active_spreadsheet_job'), false);
  assert.equal(values.get('unrelated-setting'), 'keep-me');
});
