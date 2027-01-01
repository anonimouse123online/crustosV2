import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let Dashboard;
let AuthContext;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('./test-router-shim.js', import.meta.url)) }] } });
  ({ default: Dashboard } = await vite.ssrLoadModule('/src/pages/Dashboard.jsx'));
  ({ AuthContext } = await vite.ssrLoadModule('/src/lib/AuthContext.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

test('Super Admin and Branch Owner open the same assigned-bakery dashboard', () => {
  const data = {
    branch: { id: 'branch-a', name: 'Bakery A', code: 'A', status: 'active', owner: null },
    totals: { products: 0, staff: 0, purchase_orders: 0 }, staff: [], purchases: [],
    inventory: { setup_complete: true, items: [], warning_count: 0 }, financials: {},
    shift_reporting: { financials: {}, reporting: {}, weekly_sales_trend: [], alerts: [] },
  };
  for (const role of ['admin','owner']) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
    client.setQueryData(['branch-dashboard','branch-a','','','monthly'], data);
    const auth = React.createElement(AuthContext.Provider, { value: { user: { role, operational_branch_id: 'branch-a', operational_branch_name: 'Bakery A' } } }, React.createElement(Dashboard));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.match(html, /Bakery A/);
    assert.match(html, /Branch Dashboard/);
    assert.doesNotMatch(html, /Executive Dashboard/);
    client.clear();
  }
});
