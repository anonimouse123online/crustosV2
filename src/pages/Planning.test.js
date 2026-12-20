import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let AISuggestions;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('./test-router-shim.js', import.meta.url)) }] } });
  ({ default: AISuggestions } = await vite.ssrLoadModule('/src/pages/production/AISuggestions.jsx'));
});

after(async () => { await vite?.close(); delete globalThis.window; });

const makeForecastData = () => {
  const forecasts = [];
  for (let day = 7; day <= 13; day += 1) for (const shift_type of ['morning', 'night']) forecasts.push({ forecast_date: `2026-11-${String(day).padStart(2, '0')}`, shift_type, product_id: 'p1', product_name: 'Pandesal', forecast_qty: 10, unit: 'piece', method: 'weighted_moving_average_28d', sample_count: 4, range: null, estimated_revenue: 100 });
  return {
    branch: { id: 'ww', name: 'ww' },
    history: { approved_report_count: 4, shift_totals: { morning: { revenue: 100 }, night: { revenue: 80 } }, products: [{ product_id: 'p1', product_name: 'Pandesal' }], recorded_expenses: 0 },
    history_days: 180,
    forecasts,
    production: [{ product_id: 'p1', product_name: 'Pandesal', product_unit: 'piece', recipe_id: 'r1', forecasted_demand: 20, recommended_production: 20, estimated_weekly_production_cost: null, available_stock: null, stock_basis: 'no_approved_count', reason: 'Stock requires review.', recipe_available: true, scheduled_production: 0 }],
    ingredient_plan: [],
    data_warnings: ['Finished stock is unknown.'],
    proposed_week_forecast_revenue: 1400,
  };
};

function render(Component, key, data) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity, refetchOnMount: false } } });
  if (data !== undefined) client.setQueryData(key, data);
  return renderToString(React.createElement(QueryClientProvider, { client }, React.createElement(Component)));
}

test('production suggestion page is rule-based and only offers explicit draft creation', () => {
  assert.match(render(AISuggestions, ['forecasting', '1']), /Loading approved bakery sales history/);
  const html = render(AISuggestions, ['forecasting', '1'], makeForecastData());
  assert.match(html, /Production Planning Suggestions/);
  assert.match(html, /deterministic estimates/);
  assert.match(html, /Create draft order/);
  assert.doesNotMatch(html, /Accept All Remaining|AI-powered production recommendations/);
  assert.match(html, /does not call AI, schedule production, or deduct inventory/i);
});
