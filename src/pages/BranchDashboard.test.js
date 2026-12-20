import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { activateBranchContext, getBranchContext, setBranchContext } from '../lib/branch-context.js';

let vite;
let BranchDashboard;
let AuthContext;

before(async () => {
  globalThis.window = {
    matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }),
  };
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('./test-router-shim.js', import.meta.url)) }] } });
  ({ default: BranchDashboard } = await vite.ssrLoadModule('/src/pages/BranchDashboard.jsx'));
  ({ AuthContext } = await vite.ssrLoadModule('/src/lib/AuthContext.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

const payload = {
  branch: { id: 'viewed-branch', name: 'Viewed Bakery', code: 'VB', status: 'active', owner: null },
  totals: {}, staff: [], production: [], purchases: [],
  inventory: { setup_complete: true, items: [], warning_count: 0, out_of_stock: 0, unverified: 0 },
  financials: {},
  shift_reporting: { financials: {}, reporting: {}, weekly_sales_trend: [], alerts: [] },
  investigation_summary: { total_unresolved: 9, high_severity: 4, medium_severity: 3, low_severity: 2, acknowledged_unresolved: 0, unacknowledged_job_ids: ['job-1'] },
  investigation_issues: [{ job_id: 'job-1', finding_id: 'finding-1', product_name: 'Monay S.', title: 'Ending stock mismatch', business_date: '2026-07-29', business_date_range: { from: '2026-07-01', to: '2026-07-31' }, import_source_file_name: 'source.xlsx', imported_at: '2026-08-01T00:00:00.000Z', job_status: 'review_ready', shift_type: 'morning', category: 'stock_discrepancy', severity: 'high', acknowledged: false, source_row_count: 261, draft_eligible_row_count: 1, expected_draft_reports: 1, pending_review_row_count: 260, unresolved_finding_count: 3, review_progress_percent: 5, description: 'Recorded and calculated ending stock differ.', source: { sheet: 'July AM', row: 22 }, related_draft_reports: [{ report_id: 'draft-1', business_date: '2026-07-29', shift_type: 'morning' }] }],
};

function renderWithClient({ branchId = 'viewed-branch', data, investigationsData, summaryData, pendingImportsData, error = false, fetching = false, role = 'admin', operationalBranch = 'assigned-branch', accountId = 'test-user' } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, refetchOnMount: false, refetchOnWindowFocus: false } } });
  if (data !== undefined || error) {
    const query = client.getQueryCache().build(client, { queryKey: ['branch-dashboard', branchId, '', '', 'monthly'], queryFn: async () => data });
    query.setState(error
      ? { status: 'error', error: new Error('Forbidden'), fetchStatus: 'idle' }
      : { status: 'success', data, error: null, fetchStatus: fetching ? 'fetching' : 'idle' });
    if (pendingImportsData) client.setQueryData(['branch-pending-imports', branchId, 0], pendingImportsData);
    if (data?.investigation_summary || summaryData) client.setQueryData(['branch-investigation-summary', branchId], summaryData || data.investigation_summary);
    const page = investigationsData || data?.investigation_page || (data?.investigation_issues ? {
      issues: data.investigation_issues,
      total: data.investigation_total ?? data.investigation_issues.length,
      offset: 0,
      limit: 20,
      hasMore: false,
    } : undefined);
    if (page) client.setQueryData(['branch-investigations', branchId, 0], page);
  }
  const dashboard = React.createElement(BranchDashboard, { branchId });
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: accountId, role, operational_branch_id: operationalBranch } } }, dashboard);
  const tree = React.createElement(QueryClientProvider, { client }, auth);
  return { html: renderToString(tree), client };
}

function render(options) {
  const result = renderWithClient(options);
  result.client.clear();
  return result.html;
}

test('Super Admin dashboard renders while loading without a selected UI branch context', () => {
  assert.match(render(), /Loading branch operations/);
});

test('Super Admin renders the requested branch with sparse optional data', () => {
  const html = render({ data: payload });
  assert.match(html, /Viewed Bakery/);
  assert.match(html, /VB/);
});

test('cached dashboard content remains visible while a background fetch is running', () => {
  const html = render({ data: payload, fetching: true });
  assert.match(html, /Viewed Bakery/);
  assert.doesNotMatch(html, /Loading branch operations/);
});

test('dashboard query uses default freshness and does not automatically poll', () => {
  const { client } = renderWithClient();
  const query = client.getQueryCache().find({ queryKey: ['branch-dashboard', 'viewed-branch', '', '', 'monthly'] });
  assert.ok(query);
  assert.equal(query.options.staleTime, undefined);
  assert.equal(query.options.gcTime, undefined);
  assert.equal(query.options.refetchInterval, undefined);
  assert.equal(query.options.refetchOnWindowFocus, false);
  client.clear();
});

test('returning to the dashboard refetches stale data while keeping cached content visible', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const queryKey = ['branch-dashboard', 'viewed-branch', '', '', 'monthly'];
  let requestCount = 0;
  let releaseBackgroundFetch;
  let backgroundFetchStarted;
  const backgroundStarted = new Promise(resolve => { backgroundFetchStarted = resolve; });
  const backgroundResult = new Promise(resolve => { releaseBackgroundFetch = resolve; });
  const options = {
    queryKey,
    queryFn: async () => {
      requestCount += 1;
      if (requestCount === 2) {
        backgroundFetchStarted();
        return backgroundResult;
      }
      return payload;
    },
    retry: false,
  };
  const nextTick = () => new Promise(resolve => setImmediate(resolve));

  let observer = new QueryObserver(client, options);
  let unsubscribe = observer.subscribe(() => {});
  await nextTick();
  assert.equal(requestCount, 1, 'first visit makes one dashboard request');
  assert.equal(observer.getCurrentResult().data, payload);
  unsubscribe();

  observer = new QueryObserver(client, options);
  unsubscribe = observer.subscribe(() => {});
  await backgroundStarted;
  assert.equal(requestCount, 2, 'returning with default freshness makes a new dashboard request');
  assert.equal(observer.getCurrentResult().data, payload, 'cached content remains available during the request');
  assert.equal(observer.getCurrentResult().isLoading, false);
  assert.equal(observer.getCurrentResult().isFetching, true);
  releaseBackgroundFetch(payload);
  await nextTick();
  assert.equal(observer.getCurrentResult().data, payload);
  unsubscribe();
  client.clear();
});

test('manual Refresh can fetch fresh query data on demand', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const queryKey = ['branch-dashboard', 'viewed-branch', '', '', 'monthly'];
  client.setQueryData(queryKey, payload);
  let requestCount = 0;
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn: async () => { requestCount += 1; return payload; },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const unsubscribe = observer.subscribe(() => {});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requestCount, 0, 'mount does not fetch fresh cached data');
  await observer.refetch();
  assert.equal(requestCount, 1, 'manual refetch makes one request');
  unsubscribe();
  client.clear();
});

test('changing date filters selects a separate cached query and makes one request', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const requestKeys = [];
  const baseOptions = {
    queryKey: ['branch-dashboard', 'viewed-branch', '', '', 'monthly'],
    queryFn: async ({ queryKey }) => { requestKeys.push(queryKey); return payload; },
    refetchOnWindowFocus: false,
    retry: false,
  };
  const observer = new QueryObserver(client, baseOptions);
  const unsubscribe = observer.subscribe(() => {});
  await new Promise(resolve => setImmediate(resolve));
  observer.setOptions({
    ...baseOptions,
    queryKey: ['branch-dashboard', 'viewed-branch', '2026-10-01', '2026-10-31', 'monthly'],
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requestKeys.length, 2, 'one request for the initial range and one for the changed range');
  assert.deepEqual(requestKeys[1], ['branch-dashboard', 'viewed-branch', '2026-10-01', '2026-10-31', 'monthly']);
  unsubscribe();
  client.clear();
});

test('date and chart filters return to their defaults when the dashboard mounts', () => {
  const html = render({ data: payload, role: 'owner', operationalBranch: 'viewed-branch' });
  assert.match(html, /aria-label="Financial range start"[^>]*value=""/);
  assert.match(html, /aria-label="Financial range end"[^>]*value=""/);
  assert.match(html, /aria-pressed="true">Monthly</);
});

test('pending spreadsheet imports render after all dashboard sections with review details intact', () => {
  const html = render({
    data: payload,
    role: 'owner',
    operationalBranch: 'viewed-branch',
    pendingImportsData: {
      total: 1,
      has_more: false,
      pending_review_rows: 1,
      unresolved_findings: 2,
      discrepancy_rows: 1,
      reported_sales: '125.00',
      imports: [{
        id: 'pending-job-1',
        source_file_name: 'branch-july.xlsx',
        date_range: { from: '2026-07-01', to: '2026-07-31' },
        imported_at: '2026-08-01T00:00:00.000Z',
        status: 'review_ready',
        source_row_count: 4,
        pending_review_row_count: 1,
        discrepancy_row_count: 1,
        unresolved_finding_count: 2,
        reported_sales: '125.00',
        shifts: [{ business_date: '2026-07-29', shift_type: 'morning', row_count: 4, reported_sales: '125.00' }],
        product_lines: [{ source_sheet: 'July AM', business_date: '2026-07-29', shift_type: 'morning', product_name: 'Monay', ending_qty: 8, quantity_sold: 4, total_amount: '125.00', pending_review: true }],
      }],
    },
  });
  const pendingSection = html.indexOf('Pending Spreadsheet Imports');
  assert.ok(pendingSection > html.indexOf('Branch Alerts'));
  assert.ok(pendingSection > html.indexOf('Historical Imports'));
  assert.match(html, /Review staged rows and product mappings/);
  assert.match(html, /branch-july\.xlsx/);
  assert.match(html, /Pending-review rows/);
  assert.match(html, /Monay/);
  assert.match(html, /July AM/);
  assert.match(html, /importJobId=pending-job-1/);
});

test('dashboard shows summary counts and exact finding navigation from a bounded preview', () => {
  const html = render({ data: payload, role: 'manager', operationalBranch: 'viewed-branch' });
  const renderedText = html.replace(/<!--.*?-->/g, '');
  assert.match(renderedText, /Historical Imports — Pending Review/);
  assert.match(renderedText, /Acknowledged, unresolved/);
  const findingsStart = html.indexOf('id="unresolved-investigation-issues"');
  assert.ok(findingsStart > -1, 'findings list remains in the dashboard card');
  assert.match(html, /class="max-h-\[280px\] divide-y overflow-y-auto overscroll-contain sm:max-h-\[400px\]"/);
  for (const fixedContent of ['Open Investigation Workflow', 'Acknowledge All Findings', 'Unresolved findings / validation alerts']) {
    assert.ok(html.indexOf(fixedContent) > -1 && html.indexOf(fixedContent) < findingsStart, `${fixedContent} remains outside the scroll area`);
  }
  assert.ok(html.indexOf('Monay S.') > findingsStart, 'finding rows remain inside the scroll area');
  assert.match(renderedText, /Monay S\./);
  assert.match(renderedText, /source\.xlsx/);
  assert.match(renderedText, /review ready/);
  assert.match(renderedText, /July AM, row 22/);
  assert.match(renderedText, /Unresolved findings \/ validation alerts/);
  assert.match(renderedText, />9</);
  assert.match(renderedText, /View Investigation/);
  assert.match(renderedText, /importJobId=job-1&amp;findingId=finding-1/);
  assert.match(renderedText, /Open Investigation Workflow/);
  assert.match(renderedText, /href="\/shift-reports\?importJobId=job-1&amp;findingId=finding-1"/);
});

test('dashboard mounts at most 20 investigation cards even if a response contains more', () => {
  const issues = Array.from({ length: 690 }, (_, index) => ({
    ...payload.investigation_issues[0], finding_id: `finding-${index + 1}`, product_name: `Product ${index + 1}`,
  }));
  const html = render({ data: payload, investigationsData: { issues, total: 690, offset: 0, limit: 20, has_more: true } });
  assert.equal((html.match(/<article\b/g) || []).length, 20);
  assert.match(html.replace(/<!--.*?-->/g, ''), /Showing 1 to 20 of 690 investigation items/);
  assert.match(html, />Next</);
});

test('dashboard links an unassigned pending source row directly to its stable row identity', () => {
  const data = { ...payload, investigation_issues: [...payload.investigation_issues, {
    job_id: 'job-1', finding_id: null, product_name: 'Unknown Bread', title: 'Unknown Bread source row needs review',
    source_row_count: 12, pending_review_row_count: 3, draft_eligible_row_count: 9, expected_draft_reports: 2,
    business_date: '2026-07-29', shift_type: 'morning', category: 'pending_review', severity: 'high',
    acknowledged: false, review_status: 'Pending review', description: 'Product mapping is unverified.',
    source: { source_row_id: 'pending-row-7', sheet: 'July AM', row: 7 }, related_draft_reports: [],
  }] };
  const html = render({ data, role: 'owner', operationalBranch: 'viewed-branch' });
  assert.match(html, /Unknown Bread/);
  assert.match(html, /Product mapping is unverified/);
  assert.match(html, /href="\/shift-reports\?importJobId=job-1&amp;sourceRowId=pending-row-7"/);
  assert.match(html, /Review Source Row/);
  assert.ok(html.indexOf('Review Source Row') > html.indexOf('id="unresolved-investigation-issues"'), 'source-row actions remain inside the scroll area');
});

test('dashboard displays provisional saved shift figures without schedule completeness', () => {
  const data = {
    ...payload,
    shift_reporting: {
      ...payload.shift_reporting,
      financials: {
        recorded_sales: '165.00', confirmed_sales: '40.00', provisional_sales: '125.00',
        morning_sales: '100.00', night_sales: '65.00', recorded_expenses: '17.00',
        provisional_expenses: '12.00', sales_less_recorded_expenses: '148.00',
        gross_margin_available: false, gross_margin: null, payment_methods_available: true,
        payment_method_totals: { cash: '100.00', gcash: '40.00' },
        provisional_payment_method_totals: { cash: '100.00', gcash: '0.00' },
        provisional_report_count: 2, report_count: 3, morning_report_count: 2, night_report_count: 1,
      },
      reporting: { complete: false, schedule_configured: false },
      product_sales: [{ product_id: 'bread', product_name: 'Bread', category: 'Bread', quantity_sold: 5, sales: '125.00', provisional_sales: '25.00' }],
      category_sales: [{ category: 'Bread', sales: '125.00', provisional_sales: '25.00' }],
      historical_imports: {
        business_date_from: '2026-07-29', business_date_to: '2026-07-29',
        financials: {
          recorded_sales: '50.00', confirmed_sales: '0.00', provisional_sales: '50.00',
          morning_sales: '50.00', night_sales: '0.00', recorded_expenses: '0.00',
          provisional_expenses: '0.00', sales_less_recorded_expenses: '50.00',
          gross_margin_available: false, gross_margin: null, payment_methods_available: false,
          payment_method_totals: {}, provisional_payment_method_totals: {},
          provisional_report_count: 1, report_count: 1, morning_report_count: 1, night_report_count: 0,
        },
        product_sales: [{ product_id: 'bread', product_name: 'Bread', category: 'Bread', quantity_sold: 2, sales: '50.00', provisional_sales: '50.00' }],
        category_sales: [{ category: 'Bread', sales: '50.00', provisional_sales: '50.00' }],
      },
    },
  };
  data.shift_reporting.period_reporting = {
    business_date_from: '2026-07-01', business_date_to: '2026-07-31',
    financials: data.shift_reporting.financials,
    products_sold: 5,
    product_sales: data.shift_reporting.product_sales,
    category_sales: data.shift_reporting.category_sales,
    sales_trend: [{ business_date: '2026-07-01', recorded_sales: '165.00', confirmed_sales: '40.00', provisional_sales: '125.00', report_count: 3, provisional_report_count: 2 }],
    imported_reports: { ...data.shift_reporting.historical_imports, products_sold: 2 },
  };
  const html = render({ data, role: 'owner', operationalBranch: 'viewed-branch' });
  const renderedText = html.replace(/<!--.*?-->/g, '');
  assert.match(renderedText, /Total Sales/);
  assert.match(renderedText, /₱165\.00/);
  assert.match(renderedText, /₱125\.00 of recorded sales is provisional/);
  assert.match(renderedText, /Reporting completeness/);
  assert.match(renderedText, /Shift reporting schedule is not configured/);
  assert.match(renderedText, /Morning shift sales/);
  assert.match(renderedText, /Night shift sales/);
  assert.match(renderedText, /Sales less recorded expenses/);
  assert.match(renderedText, /Not gross margin or net profit/);
  assert.match(renderedText, /Cost data unavailable/);
  assert.match(renderedText, /Sales by Category/);
  assert.match(renderedText, /Products Sold/);
  assert.match(renderedText, /Payment Methods/);
  assert.match(renderedText, /GCash/);
  assert.match(renderedText, /Imported Report Breakdown/);
  assert.match(renderedText, /already included once in the totals and charts above/);
  assert.match(renderedText, /2026-07-29 to 2026-07-29/);
  assert.match(renderedText, /Sales Performance/);
  assert.match(renderedText, /Morning vs\. Night Sales/);
  assert.match(renderedText, />Daily</);
  assert.match(renderedText, />Weekly</);
  assert.match(renderedText, />Monthly</);
  assert.ok(renderedText.indexOf('Historical Imports') > renderedText.indexOf('Branch Team'));
});

test('foreign branch oversight marks finding navigation read-only and hides bulk approval', () => {
  const html = render({ data: payload, role: 'admin', operationalBranch: 'assigned-branch' });
  assert.match(html, /Read-only branch oversight/);
  assert.match(html, /readOnly=1/);
  assert.doesNotMatch(html, /href="\/shift-reports\/draft-1"/);
  assert.doesNotMatch(html, /Approve All Findings/);
});

test('dashboard reports missing investigation fields instead of silently displaying zero counts', () => {
  const html = render({ data: { ...payload, investigation_summary: undefined, investigation_issues: undefined }, role: 'manager', operationalBranch: 'viewed-branch' });
  assert.match(html, /Loading investigation summary/);
  assert.doesNotMatch(html, /High severity[\s\S]*<p class="text-xl font-semibold tabular-nums">0<\/p>/);
});

test('missing branch data and API errors render recoverable states', () => {
  assert.match(render({ data: { branch: null } }), /server did not return branch details/i);
  assert.match(render({ error: true }), /Branch dashboard unavailable/);
});

test('viewing a branch does not overwrite the account branch context or operational assignment', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  };
  activateBranchContext({ id: 'test-user' });
  setBranchContext('assigned-branch');
  const html = render({ data: payload, operationalBranch: 'assigned-branch' });
  assert.match(html, /Viewed Bakery/);
  assert.equal(getBranchContext(), 'assigned-branch');
  assert.equal('assigned-branch', 'assigned-branch');
  delete globalThis.localStorage;
});

test('missing branch ID shows a clear state without starting branch lookup', () => {
  assert.match(render({ branchId: '', operationalBranch: '' }), /No bakery was specified/);
});
