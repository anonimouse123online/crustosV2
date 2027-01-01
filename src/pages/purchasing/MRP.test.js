import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let MRP;
let AuthContext;
let appSource;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../../test-router-shim.js', import.meta.url)) }] },
  });
  ({ default: MRP } = await vite.ssrLoadModule('/src/pages/purchasing/MRP.jsx'));
  ({ AuthContext } = await vite.ssrLoadModule('/src/lib/AuthContext.jsx'));
  appSource = await readFile(new URL('../../App.jsx', import.meta.url), 'utf8');
});

after(async () => { await vite?.close(); delete globalThis.window; });

const planningData = {
  branch: { id: 'branch-1', name: 'Biasong' },
  ingredient_plan: [],
  data_warnings: [],
  proposed_week_forecast_revenue: 12000,
};

function renderMrp(role) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['forecasting', '7'], planningData);
  client.setQueryData(['suppliers', 'active'], []);
  const page = React.createElement(MRP);
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'test-user', role } } }, page);
  const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
  client.clear();
  return html;
}

test('/purchasing/mrp renders loaded forecast data and limits budget controls to planning roles', () => {
  assert.ok(appSource.includes(`path="/purchasing/mrp" element={<RoleGate roles={['admin','manager','owner']}><MRP /></RoleGate>} />`));

  for (const role of ['admin', 'owner', 'manager']) {
    const html = renderMrp(role);
    assert.match(html, /Material Requirements/);
    assert.match(html, /Biasong/);
    assert.match(html, /Weekly operating budget/);
    assert.match(html, /Operating budget/);
    assert.match(html, /Maximum replenishment budget/);
    assert.match(html, /Calculate weekly budget/);
  }

  for (const role of ['cashier', 'production_staff']) {
    const html = renderMrp(role);
    assert.match(html, /Material Requirements/);
    assert.doesNotMatch(html, /Weekly operating budget|Maximum replenishment budget|Calculate weekly budget/);
  }
});
