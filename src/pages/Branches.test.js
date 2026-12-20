import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { buildBranchFormPayload } from '../lib/branch-form.js';

let vite;
let Branches;
let AuthContext;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('./test-router-shim.js', import.meta.url)) }] },
  });
  ({ default: Branches } = await vite.ssrLoadModule('/src/pages/Branches.jsx'));
  ({ AuthContext } = await vite.ssrLoadModule('/src/lib/AuthContext.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

test('Super Admin branch edit payload trims the name and contains only changed editable fields', () => {
  const original = { id: 'stable-branch-id', name: 'ww', code: '11', status: 'active', address: null, contact_number: null, manager_name: null, is_commissary: false, owner: { id: 'owner-id' } };
  assert.deepEqual(buildBranchFormPayload({ ...original, name: ' Biasong ' }, original), { name: 'Biasong' });
});

test('Branches page renders the updated name from the existing branch record', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnMount: false } } });
  client.setQueryData(['branches'], [{ id: 'stable-branch-id', name: 'Biasong', code: '11', status: 'active', is_commissary: false }]);
  client.setQueryData(['account_provisioning_mode'], { enabled: false });
  const page = React.createElement(Branches);
  const auth = React.createElement(AuthContext.Provider, { value: { user: { id: 'admin-id', role: 'admin', operational_branch_id: 'stable-branch-id' }, refreshUser: async () => {} } }, page);
  const html = renderToString(React.createElement(QueryClientProvider, { client }, auth));
  assert.match(html, /<p class="font-semibold text-sm">Biasong<\/p>/);
  assert.match(html, /aria-label="Edit branch"/);
  assert.doesNotMatch(html, /<p class="font-semibold text-sm">ww<\/p>/);
});
