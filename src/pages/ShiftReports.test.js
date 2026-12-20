import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let ShiftReports;
let getShiftReportStatusLabel;
let shiftReportStatusMatchesFilter;
let ShiftReportForm;
let ShiftReportWalkthrough;
let HelpTooltip;
let AuthContext;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('./test-router-shim.js', import.meta.url)) }] },
  });
  ({ default: ShiftReports, getShiftReportStatusLabel, shiftReportStatusMatchesFilter } = await vite.ssrLoadModule('/src/pages/ShiftReports.jsx'));
  ({ default: ShiftReportForm } = await vite.ssrLoadModule('/src/pages/ShiftReportForm.jsx'));
  ({ default: ShiftReportWalkthrough } = await vite.ssrLoadModule('/src/components/shift-reports/ShiftReportWalkthrough.jsx'));
  ({ default: HelpTooltip } = await vite.ssrLoadModule('/src/components/shift-reports/HelpTooltip.jsx'));
  ({ AuthContext } = await vite.ssrLoadModule('/src/lib/AuthContext.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

test('existing Shift Report lifecycle displays consistent business states', () => {
  assert.equal(getShiftReportStatusLabel('draft'), 'Pending');
  assert.equal(getShiftReportStatusLabel('submitted'), 'Submitted');
  assert.equal(getShiftReportStatusLabel('under_review'), 'Submitted');
  assert.equal(getShiftReportStatusLabel('approved'), 'Confirmed');
  assert.equal(getShiftReportStatusLabel('correction_requested'), 'Correction Required');
  assert.equal(shiftReportStatusMatchesFilter('under_review', 'submitted'), true);
  assert.equal(shiftReportStatusMatchesFilter('approved', 'confirmed'), true);
  assert.equal(shiftReportStatusMatchesFilter('draft', 'confirmed'), false);
});

test('Super Admin Shift Reports renders assigned bakery and no cross-branch selector', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity, refetchOnMount: false } } });
  const page = React.createElement(ShiftReports);
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'admin-user', role: 'admin', operational_branch_id: 'ww-id', operational_branch_name: 'ww' } } }, page);
  const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
  assert.match(html, /Shift Reporting Monitor/);
  assert.match(html, /Monitor shift reports for ww/);
  assert.match(html, /New Shift Report/);
  assert.match(html, /Import New Spreadsheet/);
  assert.match(html, /href="\/shift-reports\?importMode=1&amp;newImport=1"/);
  assert.doesNotMatch(html, /Branch filter|All active branches/);
});

test('Branch Owner can open the assigned bakery spreadsheet workflow', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['branches', 'spreadsheet-import'], [
    { id: 'assigned-bakery', name: 'Assigned Bakery', status: 'active' },
    { id: 'foreign-bakery', name: 'Foreign Bakery', status: 'active' },
  ]);
  globalThis.__crustosTestLocation = { pathname: '/shift-reports', search: '?importMode=1&newImport=1' };
  try {
    const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'owner-user', role: 'owner', operational_branch_id: 'assigned-bakery', operational_branch_name: 'Assigned Bakery' } } }, React.createElement(ShiftReports));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.match(html, /Import New Spreadsheet/);
    assert.match(html, /Excel workbook/);
    assert.match(html, /Preview workbook/);
    assert.match(html, /Assigned Bakery/);
    assert.doesNotMatch(html, /Foreign Bakery/);
    assert.doesNotMatch(html, /Select a bakery|All active branches/);
  } finally {
    delete globalThis.__crustosTestLocation;
    client.clear();
  }
});

test('Import New Spreadsheet opens the blank import panel and returns to monitoring', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  globalThis.__crustosTestLocation = { pathname: '/shift-reports', search: '?importMode=1&newImport=1' };
  try {
    const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'admin-user', role: 'admin', operational_branch_id: 'ww-id', operational_branch_name: 'ww' } } }, React.createElement(ShiftReports));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.match(html, /Import New Spreadsheet/);
    assert.match(html, /Excel workbook/);
    assert.match(html, /Preview workbook/);
    assert.match(html, /href="\/shift-reports"[^>]*>.*Back to Shift Reporting Monitor/s);
    assert.doesNotMatch(html, /Expected shift status|Business date filter/);
  } finally {
    delete globalThis.__crustosTestLocation;
    client.clear();
  }
});

test('imported Shift Reports view renders all saved historical drafts and can clear the filter', () => {
  const jobId = 'july-job';
  const reports = Array.from({ length: 6 }, (_, index) => ({ id: `saved-${index}`, business_date: `2026-07-${String(29 + Math.floor(index / 2)).padStart(2, '0')}`, shift_type: index % 2 ? 'night' : 'morning', status: 'draft', reporter_id: 'original-reporter', product_line_count: 30 + index, source_file_name: 'JULY-2026.xlsx' }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['spreadsheet-import-records', 'admin-user', jobId], { job_id: jobId, status: 'confirmed', source_file_name: 'JULY-2026.xlsx', reports });
  client.setQueryData(['spreadsheet-import-records', 'owner-user', jobId], { job_id: jobId, status: 'confirmed', source_file_name: 'JULY-2026.xlsx', reports });
  globalThis.__crustosTestLocation = { pathname: '/shift-reports', search: `?importJobId=${jobId}&returnReportId=original-report` };
  try {
    const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'admin-user', role: 'admin', operational_branch_id: 'biasong', operational_branch_name: 'Biasong' } } }, React.createElement(ShiftReports));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.match(html, /Imported shift reports/);
    assert.match(html, /JULY-2026.xlsx/);
    assert.match(html, /Clear imported-record filter/);
    assert.match(html, /Back to Shift Report/);
    assert.match(html, /href="\/shift-reports\/original-report"/);
    assert.match(html, /Prepare a Shift Report workbook/);
    assert.match(html, /View report|Continue/);
    assert.equal((html.match(/2026-07-2[9]|2026-07-30|2026-07-31/g) || []).length >= 6, true);
    assert.doesNotMatch(html, /Business date filter/);
    assert.doesNotMatch(html, /Approved financial summary/);

    const ownerAuth = React.createElement(AuthContext.Provider, { value: { user: { id: 'owner-user', role: 'owner', operational_branch_id: 'biasong', operational_branch_name: 'Biasong' } } }, React.createElement(ShiftReports));
    const ownerHtml = renderToString(React.createElement(QueryClientProvider, { client }, ownerAuth));
    assert.match(ownerHtml, /Continue/);
    assert.match(ownerHtml, /href="\/shift-reports\/saved-0\/edit"/);
  } finally {
    delete globalThis.__crustosTestLocation;
    client.clear();
  }
});

test('New Shift Report renders the assigned bakery without a bakery selector', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity, refetchOnMount: false } } });
  const page = React.createElement(ShiftReportForm);
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'admin-user', role: 'admin', operational_branch_id: 'ww-id', operational_branch_name: 'ww', full_name: 'kurt paul' } } }, page);
  const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
  assert.match(html, /New Shift Report/);
  assert.match(html, /ww/);
  assert.match(html, /Morning/);
  assert.match(html, /Night/);
  assert.match(html, /Choose or capture/);
  assert.match(html, /Images attached here are saved with the report/);
  assert.match(html, /AI extraction is optional/);
  assert.match(html, /How to Fill This Report/);
  assert.match(html, /aria-label="Help: Refunds and returns \(all payment methods\)"/);
  assert.doesNotMatch(html, /Select a bakery/);
});

test('walkthrough renders its first step and Cebuano language control accessibly', () => {
  const html = renderToString(React.createElement(ShiftReportWalkthrough, { open: true, stepIndex: 0, locale: 'ceb', onLocaleChange() {}, onPrevious() {}, onNext() {}, onSkip() {}, onFinish() {} }));
  assert.match(html, /role="dialog"/);
  assert.match(html, /Impormasyon sa shift/);
  assert.match(html, /Pinulongan sa giya/);
  const tooltip = renderToString(React.createElement(HelpTooltip, { helpKey: 'beginning', label: 'Beginning', locale: 'en' }));
  assert.match(tooltip, /aria-label="Help: Beginning"/);
});
