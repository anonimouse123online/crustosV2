import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let Products;
let AuthContext;
before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../test-router-shim.js', import.meta.url)) }] } });
  ({ default: Products } = await vite.ssrLoadModule('/src/pages/inventory/Products.jsx'));
  ({ AuthContext } = await vite.ssrLoadModule('/src/lib/AuthContext.jsx'));
});
after(async () => { await vite?.close(); delete globalThis.window; delete globalThis.__crustosTestLocation; });

test('Products import filter shows only catalog records linked to the confirmed job and can be cleared', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['spreadsheet-import-records', 'admin-user', 'july-job'], { job_id: 'july-job', status: 'confirmed', source_file_name: 'JULY-2026.xlsx', products: [{ id: 'july-product', name: 'Pandesal Imported', category: 'bread', status: 'active', unit: 'pcs', selling_price: 5, branch_id: 'biasong' }], reports: [] });
  globalThis.__crustosTestLocation = { pathname: '/inventory/products', search: '?importJobId=july-job' };
  try {
    const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'admin-user', role: 'admin', operational_branch_id: 'biasong' } } }, React.createElement(Products));
    const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
    assert.match(html, /Pandesal Imported/);
    assert.match(html, /JULY-2026.xlsx/);
    assert.match(html, /Clear imported-record filter/);
    assert.doesNotMatch(html, /Unrelated Branch Product/);
  } finally {
    delete globalThis.__crustosTestLocation;
    client.clear();
  }
});
