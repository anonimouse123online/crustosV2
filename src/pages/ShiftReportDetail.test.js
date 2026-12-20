import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { setTestRouteLocation, setTestRouteParams } from './shift-report-test-router-shim.js';

let vite;
let ShiftReportDetail;
let AuthContext;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('./shift-report-test-router-shim.js', import.meta.url)) }] } });
  ({ default: ShiftReportDetail } = await vite.ssrLoadModule('/src/pages/ShiftReportDetail.jsx'));
  ({ AuthContext } = await vite.ssrLoadModule('/src/lib/AuthContext.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

test('submitted morning and night report history renders Manila dates from API-normalized audit timestamps', () => {
  const events = [
    { id: 'event-1', action: 'draft_created', actor: { full_name: 'Staff' }, to_status: 'draft', created_date: '2026-11-06T02:10:00.000Z' },
    { id: 'event-2', action: 'draft_updated', actor: { full_name: 'Staff' }, from_status: 'draft', to_status: 'draft', created_date: '2026-11-06T02:14:00.000Z' },
    { id: 'event-3', action: 'submitted', actor: { full_name: 'Staff' }, from_status: 'draft', to_status: 'submitted', created_date: '2026-11-06T02:19:50.000Z' },
  ];
  for (const shiftType of ['morning', 'night']) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
    const report = { id: 'report-id', branch: { name: 'ww' }, shift_type: shiftType, business_date: '2026-11-06', reporter: { full_name: 'Staff' }, reporter_id: 'staff-id', status: 'submitted', revision: 1, total_quantity_sold: 0 };
    client.setQueryData(['shift-report', 'report-id'], report);
    client.setQueryData(['shift-report-history', 'report-id'], { revisions: [{ id: 'revision-1', revision: 1, snapshot_kind: 'submitted', author: { full_name: 'Staff' }, submitted_at: '2026-11-06T02:19:50.000Z', snapshot: {} }], events });
    setTestRouteParams({ id: 'report-id' });
    const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'staff-id', role: 'cashier' } } }, React.createElement(ShiftReportDetail));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.match(html, /Revision and approval history/);
    assert.equal((html.match(/Nov 6, 2026, 10:10 AM/g) || []).length, 1);
    assert.equal((html.match(/Nov 6, 2026, 10:14 AM/g) || []).length, 1);
    assert.equal((html.match(/Nov 6, 2026, 10:19 AM/g) || []).length, 2);
    const renderedEvents = html.slice(html.indexOf('draft created'));
    assert.ok(renderedEvents.indexOf('draft created') < renderedEvents.indexOf('draft updated'));
    assert.ok(renderedEvents.indexOf('draft updated') < renderedEvents.indexOf('submitted'));
    client.clear();
  }
  setTestRouteParams({});
});

test('missing and malformed audit timestamps show Date unavailable instead of Invalid Date', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['shift-report', 'report-id'], { id: 'report-id', branch: { name: 'ww' }, shift_type: 'morning', business_date: '2026-11-06', reporter: {}, reporter_id: 'staff-id', status: 'submitted', total_quantity_sold: 0 });
  client.setQueryData(['shift-report-history', 'report-id'], { revisions: [], events: [
    { id: 'missing', action: 'draft_created', actor: {}, to_status: 'draft' },
    { id: 'malformed', action: 'submitted', actor: {}, to_status: 'submitted', created_date: 'not-a-date' },
  ] });
  setTestRouteParams({ id: 'report-id' });
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'staff-id', role: 'cashier' } } }, React.createElement(ShiftReportDetail));
  const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
  assert.equal((html.match(/Date unavailable/g) || []).length, 2);
  assert.doesNotMatch(html, /Invalid Date/);
  client.clear();
  setTestRouteParams({});
});

test('assigned Super Admin and Branch Owner see self-confirmation with issues surfaced first', () => {
  for (const role of ['admin','owner']) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
    client.setQueryData(['shift-report', 'report-id'], {
      id: 'report-id', branch: { name: 'Bakery A' }, branch_id: 'branch-a', shift_type: 'morning', business_date: '2026-11-06',
      reporter: { full_name: 'Assigned Operator' }, reporter_id: 'operator-a', status: 'submitted', revision: 1, total_quantity_sold: 0,
      confirmation_warnings: [{ code: 'cash_shortage', severity: 'material', amount: '-5.00', message: 'Cash count is below expected closing cash.' }],
    });
    client.setQueryData(['shift-report-history', 'report-id'], { revisions: [], events: [] });
    setTestRouteParams({ id: 'report-id' });
    const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'operator-a', role, operational_branch_id: 'branch-a' } } }, React.createElement(ShiftReportDetail));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.match(html, /Confirm Report/);
    assert.match(html, /Reconciliation issues to review/);
    assert.match(html, /Cash count is below expected closing cash/);
    assert.match(html, /Submitted/);
    client.clear();
  }
  setTestRouteParams({});
});

test('cashiers and branch-overseeing Super Admin cannot self-confirm a foreign bakery report', () => {
  for (const user of [
    { id: 'operator-a', role: 'cashier', operational_branch_id: 'branch-a' },
    { id: 'operator-a', role: 'admin', operational_branch_id: 'branch-b' },
  ]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
    client.setQueryData(['shift-report', 'report-id'], {
      id: 'report-id', branch: { name: 'Bakery A' }, branch_id: 'branch-a', shift_type: 'night', business_date: '2026-11-06',
      reporter: { full_name: 'Assigned Operator' }, reporter_id: 'operator-a', status: 'submitted', total_quantity_sold: 0, confirmation_warnings: [],
    });
    client.setQueryData(['shift-report-history', 'report-id'], { revisions: [], events: [] });
    setTestRouteParams({ id: 'report-id' });
    const auth = React.createElement(AuthContext.Provider, { value: { user } }, React.createElement(ShiftReportDetail));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.doesNotMatch(html, />Confirm Report</);
    client.clear();
  }
  setTestRouteParams({});
});

test('direct Shift Report Details access links Super Admin to monitoring and preserves import return target', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['shift-report', 'report-id'], {
    id: 'report-id', import_job_id: 'job-42', branch: { name: 'Bakery A' }, branch_id: 'branch-a', shift_type: 'morning',
    business_date: '2026-11-06', reporter: { full_name: 'Operator' }, reporter_id: 'operator-a', status: 'submitted', total_quantity_sold: 0,
  });
  client.setQueryData(['shift-report-history', 'report-id'], { revisions: [], events: [] });
  setTestRouteParams({ id: 'report-id' });
  setTestRouteLocation({ pathname: '/shift-reports/report-id', search: '' });
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'admin-user', role: 'admin', operational_branch_id: 'branch-a' } } }, React.createElement(ShiftReportDetail));
  const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
  assert.match(html, /href="\/shift-reports"[^>]*>.*Back to reports/s);
  assert.match(html, /href="\/shift-reports\?importJobId=job-42&amp;returnReportId=report-id"[^>]*>Review Import/);
  client.clear();
  setTestRouteParams({});
  setTestRouteLocation(null);
});

test('confirmed imported source is shown as read-only human-readable row details', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['shift-report', 'report-id'], {
    id: 'report-id', import_job_id: 'job-42', branch: { name: 'Bakery A' }, branch_id: 'branch-a', shift_type: 'morning',
    business_date: '2026-07-29', reporter: { full_name: 'Operator' }, reporter_id: 'operator-a', status: 'approved', total_quantity_sold: 147,
  });
  client.setQueryData(['shift-report-history', 'report-id'], { revisions: [], events: [] });
  client.setQueryData(['shift-report-import-source', 'report-id', 0], {
    job: { id: 'job-42', sourceFileName: 'July.xlsx', sourceHash: 'audit-hash', status: 'confirmed', aiMetadata: { status: 'analyzed' } },
    total: 1, offset: 0, limit: 100, rows: [{
      productName: 'Pan de Sal', sourceSheet: 'July 29 AM', sourceRow: 22, businessDate: '2026-07-29', shiftType: 'morning',
      beginningQty: 180, producedQty: 0, endingQty: 33, quantitySold: 147, unitPrice: 5, totalAmount: 735,
      originalValues: { beginningQty: 180, producedQty: 0, endingQty: 33, quantitySold: 147, unitPrice: 5, totalAmount: 735, productId: null, formulas: { totalAmount: 'J22*K22' } },
      corrections: {}, sourceCells: { productName: 'A22', totalAmount: 'L22' },
    }],
  });
  setTestRouteParams({ id: 'report-id' });
  setTestRouteLocation({ pathname: '/shift-reports/report-id', search: '' });
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'reader', role: 'admin', operational_branch_id: 'branch-a' } } }, React.createElement(ShiftReportDetail));
  const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
  assert.match(html, /Spreadsheet import source/);
  assert.match(html, /Pan de Sal/);
  assert.match(html, /Beginning Stock/);
  assert.match(html, /No corrections/);
  assert.doesNotMatch(html, /productId|product_id/);
  assert.match(html, /View source formulas/);
  client.clear();
  setTestRouteParams({});
  setTestRouteLocation(null);
});
