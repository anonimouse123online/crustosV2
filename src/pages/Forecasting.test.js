import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let vite;
let Forecasting;
let ForecastRequestState;
let ForecastResults;
let ForecastAssistantPanel;
let FORECAST_HORIZONS;
let requestDemandForecast;

before(async () => {
  globalThis.window = { matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }) };
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('./test-router-shim.js', import.meta.url)) }] } });
  const module = await vite.ssrLoadModule('/src/pages/Forecasting.jsx');
  Forecasting = module.default;
  ForecastRequestState = module.ForecastRequestState;
  ForecastResults = module.ForecastResults;
  ForecastAssistantPanel = module.ForecastAssistantPanel;
  FORECAST_HORIZONS = module.FORECAST_HORIZONS;
  requestDemandForecast = module.requestDemandForecast;
});

after(async () => { await vite?.close(); delete globalThis.window; });

const makeData = () => {
  const forecasts = [];
  for (let day = 8; day < 15; day += 1) {
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    forecasts.push(
      { forecast_date: date, shift_type: 'morning', product_id: 'p1', product_name: 'Pandesal', forecast_qty: 4, unit: 'piece', method: 'weighted_moving_average_28d', sample_count: 4, range: { lower: 2, upper: 6 }, estimated_revenue: 40, quality: { warnings: ['One unusually high report is excluded.'] } },
      { forecast_date: date, shift_type: 'night', product_id: 'p1', product_name: 'Pandesal', forecast_qty: 6, unit: 'piece', method: 'weighted_moving_average_28d', sample_count: 4, range: { lower: 4, upper: 8 }, estimated_revenue: 60, quality: { warnings: ['One unusually high report is excluded.'] } },
      { forecast_date: date, shift_type: 'morning', product_id: 'p2', product_name: 'Ensaymada', forecast_qty: null, unit: 'piece', method: 'insufficient_data', sample_count: 0, range: null, estimated_revenue: null, quality: { warnings: ['Product history is limited; the forecast is preliminary.'] } },
      { forecast_date: date, shift_type: 'night', product_id: 'p2', product_name: 'Ensaymada', forecast_qty: null, unit: 'piece', method: 'insufficient_data', sample_count: 0, range: null, estimated_revenue: null, quality: { warnings: ['Product history is limited; the forecast is preliminary.'] } },
    );
  }
  return {
    branch: { id: 'ww-id', name: 'ww' },
    horizon_days: 7,
    history_days: 180,
    history: { approved_report_count: 12, products: [{ product_id: 'p1', product_name: 'Pandesal', quantity: 200 }], shift_totals: { morning: { revenue: 800 }, night: { revenue: 900 } } },
    forecasts,
    data_warnings: ['Missing report days are unknown, not zero sales.'],
  };
};

function render(Component, props = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return renderToString(React.createElement(QueryClientProvider, { client }, React.createElement(Component, props)));
}

test('horizon defaults to seven days and exposes 7, 14, and 30 day choices', () => {
  assert.deepEqual(FORECAST_HORIZONS, [7, 14, 30]);
  const html = render(Forecasting);
  assert.match(html, /Demand Forecasting/);
  assert.match(html, /No forecasts yet/);
  assert.match(html, /Run Forecast/);
  assert.match(html, /<option value="7" selected="">7 days<\/option>/);
  assert.match(html, /<option value="14">14 days<\/option>/);
  assert.match(html, /<option value="30">30 days<\/option>/);
});

test('forecast requests use only the chosen horizon and reject unsupported days', async () => {
  const calls = [];
  const fakeApi = { forecasting: { overview: filters => { calls.push(filters); return Promise.resolve({ horizon_days: filters.days }); } } };
  for (const days of FORECAST_HORIZONS) assert.deepEqual(await requestDemandForecast(fakeApi, days), { horizon_days: days });
  assert.deepEqual(calls, [{ days: 7 }, { days: 14 }, { days: 30 }]);
  assert.throws(() => requestDemandForecast(fakeApi, 1), /7, 14, or 30/);
});

test('loading and request failure states are visible and retryable', () => {
  assert.match(render(ForecastRequestState, { status: 'loading' }), /Running the branch forecast/);
  const errorHtml = render(ForecastRequestState, { status: 'error', error: new Error('Branch forecast unavailable.'), onRetry() {} });
  assert.match(errorHtml, /Could not run the forecast/);
  assert.match(errorHtml, /Branch forecast unavailable/);
  assert.match(errorHtml, /Retry forecast/);
});

test('results render branch-scoped summary, product chart, history baseline, daily table, and warnings', () => {
  const html = render(ForecastResults, { data: makeData(), horizon: 7, selectedProductId: 'p1', onSelectProduct() {} });
  assert.match(html, /ww/);
  assert.match(html, /Predicted product demand by day/);
  assert.match(html, /Predicted quantity by product/);
  assert.match(html, /200 piece/);
  assert.match(html, /70 piece/);
  assert.match(html, /Daily forecast details/);
  assert.match(html, /Missing report days are unknown/);
  assert.match(html, /One unusually high report is excluded/);
  assert.match(html, /Insufficient data/);
  assert.match(html, /Nov 8/);
});

test('empty report history and genuine zero-sales forecasts are distinct states', () => {
  const empty = render(ForecastResults, { data: { branch: { name: 'ww' }, history_days: 180, history: { approved_report_count: 0, products: [] }, forecasts: [], data_warnings: [] }, horizon: 7, onSelectProduct() {} });
  assert.match(empty, /No approved Shift Reports found/);
  assert.match(empty, /No active products were returned/);

  const zeroSales = makeData();
  zeroSales.forecasts = zeroSales.forecasts.filter(row => row.product_id === 'p1').map(row => ({ ...row, forecast_qty: 0 }));
  const zeroHtml = render(ForecastResults, { data: zeroSales, horizon: 7, selectedProductId: 'p1', onSelectProduct() {} });
  assert.match(zeroHtml, /Zero-sales forecast/);
  assert.doesNotMatch(zeroHtml, /No approved Shift Reports found/);
});

test('AI planning suggestions are optional, cite context, and preserve the deterministic forecast on failure', () => {
  const unavailable = render(ForecastAssistantPanel, { data: { aiAvailable: false, message: 'Groq is not configured.' }, onRun() {}, disabled: false });
  assert.match(unavailable, /Groq is not configured/);
  assert.match(unavailable, /deterministic forecast above remains available/);
  const failed = render(ForecastAssistantPanel, { error: new Error('Provider unavailable.'), onRun() {}, disabled: false });
  assert.match(failed, /Provider unavailable/);
  assert.match(failed, /deterministic forecast above remains available/);
  const supported = render(ForecastAssistantPanel, { data: { aiAvailable: true, branch: { name: 'Assigned bakery' }, based_on: { approved_report_count: 8 }, recommendations: [{ kind: 'demand', action: 'review_demand', target_name: 'Pandesal', suggested_quantity: 12, unit: 'piece', evidence: [{ id: 'f1', source: 'deterministic_prediction', context: 'Approved reports support a baseline.' }] }] }, onRun() {}, disabled: false });
  assert.match(supported, /AI proposed quantity for staff review/);
  assert.match(supported, /<b>12<!-- --> <!-- -->piece<\/b>/);
  assert.match(supported, /Deterministic forecast/);
  assert.match(supported, /Approved reports support a baseline/);
});
