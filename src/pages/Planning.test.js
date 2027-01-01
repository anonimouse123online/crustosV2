import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { api } from '../api/client.js';

test('Production Orders are removed while Purchase Orders remain available', async () => {
  const appSource = await readFile(new URL('../App.jsx', import.meta.url), 'utf8');
  const layoutSource = await readFile(new URL('../components/Layout.jsx', import.meta.url), 'utf8');
  const suggestionsSource = await readFile(new URL('./production/AISuggestions.jsx', import.meta.url), 'utf8');

  assert.doesNotMatch(appSource, /ProductionOrders/);
  assert.match(appSource, /path="\/production" element=/);
  assert.match(appSource, /to="\/production\/recipes" replace/);
  assert.match(appSource, /path="\/production\/recipes"/);
  assert.match(appSource, /path="\/production\/ai-suggestions"/);
  assert.match(appSource, /path="\/purchasing"/);
  assert.match(layoutSource, /label: 'AI Suggestions', path: '\/production\/ai-suggestions'/);
  assert.match(suggestionsSource, /api\.forecasting\.overview\(\{ days: 1 \}\)/);
  assert.doesNotMatch(suggestionsSource, /ProductionOrder|useMutation|createDraft|\.mutate\(/);
  assert.throws(() => api.entities.ProductionOrder, /Unsupported API resource: ProductionOrder/);
  assert.equal(typeof api.entities.PurchaseOrder?.list, 'function');
  assert.equal(typeof api.planning.createDraftPurchaseOrder, 'function');
});
