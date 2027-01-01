import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertTriangle, BarChart3, CalendarDays, Play, RefreshCw, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export const FORECAST_HORIZONS = [7, 14, 30];

const peso = value => value == null || !Number.isFinite(Number(value))
  ? 'Incomplete'
  : new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value));

export function formatForecastDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return 'Date unavailable';
  const date = new Date(`${value.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' }).format(date);
}

/** Calls the existing authenticated forecasting API. The server selects and validates the operational branch. */
export function requestDemandForecast(apiClient, horizon) {
  const days = Number(horizon);
  if (!FORECAST_HORIZONS.includes(days)) throw new Error('Choose a forecast horizon of 7, 14, or 30 days.');
  return apiClient.forecasting.overview({ days });
}

function getTrend(rows) {
  const byDate = new Map();
  for (const row of rows) {
    const values = byDate.get(row.forecast_date) || [];
    values.push(row.forecast_qty);
    byDate.set(row.forecast_date, values);
  }
  const completeDays = [...byDate.entries()]
    .filter(([, values]) => values.length > 0 && values.every(value => value != null && Number.isFinite(Number(value))))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, values]) => values.reduce((sum, value) => sum + Number(value), 0));
  if (completeDays.length < 2) return 'Insufficient history';
  const first = completeDays[0];
  const last = completeDays.at(-1);
  if (first === 0) return last === 0 ? 'Stable' : 'Increasing';
  const change = (last - first) / first;
  return change > 0.05 ? 'Increasing' : change < -0.05 ? 'Declining' : 'Stable';
}

export function summarizeForecastProducts(data) {
  const rows = Array.isArray(data?.forecasts) ? data.forecasts : [];
  const historical = new Map((data?.history?.products || []).map(product => [product.product_id, product]));
  const byProduct = new Map();
  for (const row of rows) {
    if (!row?.product_id) continue;
    const product = byProduct.get(row.product_id) || {
      product_id: row.product_id,
      product_name: row.product_name || 'Unnamed product',
      unit: row.unit || '',
      rows: [],
    };
    product.rows.push(row);
    byProduct.set(row.product_id, product);
  }
  return [...byProduct.values()].map(product => {
    const complete = product.rows.length > 0 && product.rows.every(row => row.forecast_qty != null && Number.isFinite(Number(row.forecast_qty)));
    const revenueComplete = product.rows.length > 0 && product.rows.every(row => row.estimated_revenue != null && Number.isFinite(Number(row.estimated_revenue)));
    const revenue = revenueComplete ? product.rows.reduce((sum, row) => sum + Number(row.estimated_revenue), 0) : null;
    return {
      ...product,
      predicted_quantity: complete ? product.rows.reduce((sum, row) => sum + Number(row.forecast_qty), 0) : null,
      estimated_revenue: revenue == null ? null : Number(revenue.toFixed(2)),
      historical_quantity: historical.has(product.product_id) ? Number(historical.get(product.product_id).quantity) : null,
      trend: getTrend(product.rows),
      known_row_count: product.rows.filter(row => row.forecast_qty != null).length,
    };
  }).sort((left, right) => left.product_name.localeCompare(right.product_name));
}

export function collectForecastWarnings(data) {
  const warnings = [
    ...(Array.isArray(data?.data_warnings) ? data.data_warnings : []),
    ...(Array.isArray(data?.forecasts) ? data.forecasts.flatMap(row => row?.quality?.warnings || []) : []),
  ];
  return [...new Set(warnings.filter(item => typeof item === 'string' && item.trim()))];
}

const recommendationLabels = {
  review_demand: 'Review demand pattern',
  review_production: 'Review forecast quantity',
  verify_inventory: 'Verify inventory balance',
  review_replenishment: 'Review replenishment need',
  review_data_quality: 'Review data completeness',
};
const evidenceLabels = {
  approved_history: 'Approved historical data',
  deterministic_prediction: 'Deterministic forecast',
  current_plan: 'Current planning baseline',
  verified_inventory: 'Verified ingredient inventory',
  inventory_status: 'Inventory verification status',
  data_quality: 'Data quality',
};

export function ForecastAssistantPanel({ data, error, isPending, onRun, disabled }) {
  return <Card aria-label="Optional AI planning assistance"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4" aria-hidden="true" />Optional AI planning suggestions</CardTitle><p className="text-xs text-muted-foreground">When requested, selected planning context is sent to Groq for this bakery’s approved history, deterministic forecasts, recipes, and verified ingredient balances. Suggestions do not change stock or create orders.</p></CardHeader><CardContent className="space-y-3">
    <Button type="button" variant="outline" onClick={onRun} disabled={disabled || isPending}>{isPending ? <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Preparing suggestions…</> : <><Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />Get AI planning suggestions</>}</Button>
    {error && <p role="alert" className="text-sm text-amber-800">AI suggestions are unavailable: {error.message || 'The request failed.'} The deterministic forecast above remains available.</p>}
    {data?.aiAvailable === false && <p role="status" className="text-sm text-muted-foreground">{data.message} The deterministic forecast above remains available.</p>}
    {data?.aiAvailable && <>
      <p className="text-xs text-muted-foreground">Generated for {data.branch?.name || 'your assigned bakery'} from {data.basedOn?.approved_report_count ?? data.basedOn?.approvedReportCount ?? 0} approved reports. Predictions and recommendations are review-only.</p>
      {data.data_warnings?.length > 0 && <ul role="status" className="list-inside list-disc rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">{data.data_warnings.map((warning,index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul>}
      {data.recommendations?.length ? <ul className="space-y-3">{data.recommendations.map((item,index) => <li key={`${item.kind}-${item.target_id || ''}-${index}`} className="rounded-md border p-3"><p className="text-sm font-semibold">{recommendationLabels[item.action] || 'Review suggestion'}{item.target_name ? ` · ${item.target_name}` : ''}</p>{item.suggested_quantity != null && <p className="mt-1 text-sm">AI proposed quantity for staff review: <b>{item.suggested_quantity} {item.unit || ''}</b></p>}<ul className="mt-2 list-inside list-disc space-y-1 text-xs text-muted-foreground">{(item.evidence || []).map(fact => <li key={fact.id}><span className="font-medium">{evidenceLabels[fact.source] || 'Supporting context'}:</span> {fact.context}</li>)}</ul></li>)}</ul> : <p role="status" className="text-sm text-muted-foreground">No AI recommendations were supported by the available evidence. Review the deterministic forecast and data quality details above.</p>}
    </>}
  </CardContent></Card>;
}

/** @param {{ status: string, error?: Error, onRetry?: () => void }} props */
export function ForecastRequestState({ status, error, onRetry }) {
  if (status === 'loading') return <Card aria-live="polite"><CardContent className="flex min-h-56 flex-col items-center justify-center gap-3 p-8 text-center"><RefreshCw className="h-6 w-6 animate-spin text-primary" aria-hidden="true" /><p className="text-sm font-medium">Running the branch forecast…</p><p className="text-xs text-muted-foreground">Analyzing approved Morning and Night Shift Reports.</p></CardContent></Card>;
  if (status === 'error') return <Card><CardContent role="alert" className="flex flex-col items-center gap-3 p-8 text-center"><AlertTriangle className="h-6 w-6 text-destructive" aria-hidden="true" /><p className="text-sm font-semibold">Could not run the forecast</p><p className="max-w-xl text-sm text-muted-foreground">{error?.message || 'Forecasting is temporarily unavailable. Your reports and inventory have not changed.'}</p>{onRetry && <Button type="button" variant="outline" onClick={onRetry}>Retry forecast</Button>}</CardContent></Card>;
  return <Card><CardContent className="flex min-h-64 flex-col items-center justify-center gap-3 p-8 text-center"><BarChart3 className="h-9 w-9 text-muted-foreground" aria-hidden="true" /><h2 className="text-base font-semibold">No forecasts yet</h2><p className="max-w-md text-sm text-muted-foreground">Choose 7, 14, or 30 future days, then run a forecast using approved shift-report history for your assigned bakery.</p></CardContent></Card>;
}

export function ForecastResults({ data, horizon, selectedProductId, onSelectProduct }) {
  const rows = Array.isArray(data?.forecasts) ? data.forecasts : [];
  const products = summarizeForecastProducts(data);
  const warnings = collectForecastWarnings(data);
  const historyCount = Number(data?.history?.approved_report_count || 0);
  const forecastableRows = rows.filter(row => row.forecast_qty != null && Number.isFinite(Number(row.forecast_qty)));
  const completeRevenue = rows.length > 0 && rows.every(row => row.estimated_revenue != null && Number.isFinite(Number(row.estimated_revenue)));
  const revenueTotal = completeRevenue ? rows.reduce((sum, row) => sum + Number(row.estimated_revenue), 0) : null;
  const productId = products.some(product => product.product_id === selectedProductId) ? selectedProductId : products[0]?.product_id || '';
  const productRows = rows.filter(row => row.product_id === productId).sort((left, right) => left.forecast_date.localeCompare(right.forecast_date) || left.shift_type.localeCompare(right.shift_type));
  const chartData = useMemo(() => {
    const byDate = new Map();
    for (const row of productRows) {
      const current = byDate.get(row.forecast_date) || { date: formatForecastDate(row.forecast_date) };
      current[row.shift_type === 'morning' ? 'Morning' : 'Night'] = row.forecast_qty == null ? null : Number(row.forecast_qty);
      byDate.set(row.forecast_date, current);
    }
    return [...byDate.values()];
  }, [productRows]);
  const hasZeroSalesForecast = forecastableRows.length > 0 && forecastableRows.every(row => Number(row.forecast_qty) === 0) && forecastableRows.some(row => Number(row.sample_count) > 0);
  const hasInsufficientHistory = rows.length > 0 && forecastableRows.length === 0;

  return <section className="space-y-5" aria-label="Demand forecast results">
    <p className="text-sm text-muted-foreground">Forecast for <span className="font-medium text-foreground">{data?.branch?.name || 'assigned bakery'}</span>. Branch scope is resolved from your authenticated account.</p>
    {historyCount === 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">No approved Shift Reports found</p><p className="mt-1">The {data?.history_days || 180}-day history contains no approved Morning or Night reports. POS transactions are excluded. Forecast values remain unavailable until approved report history exists.</p></div>}
    {hasInsufficientHistory && historyCount > 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">Insufficient product history</p><p className="mt-1">Approved reports exist, but they do not contain enough usable product and shift observations to calculate a demand estimate. Missing values are not treated as zero.</p></div>}
    {hasZeroSalesForecast && <div role="status" className="rounded-lg border border-sky-300 bg-sky-50 p-4 text-sm text-sky-950"><p className="font-semibold">Zero-sales forecast</p><p className="mt-1">The forecast is zero for each row with usable history. This reflects recorded approved-report sales, not missing data.</p></div>}
    {warnings.length > 0 && <section role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><div className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true" />Data quality warnings</div><ul className="list-inside list-disc space-y-1">{warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul></section>}

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Forecast horizon</p><p className="mt-1 text-2xl font-semibold">{horizon} days</p><p className="text-xs text-muted-foreground">Future business days from today</p></CardContent></Card>
      <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Products with estimates</p><p className="mt-1 text-2xl font-semibold">{new Set(forecastableRows.map(row => row.product_id)).size} / {products.length}</p><p className="text-xs text-muted-foreground">Missing forecasts remain visible below</p></CardContent></Card>
      <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Product-shift rows estimated</p><p className="mt-1 text-2xl font-semibold">{forecastableRows.length} / {rows.length}</p><p className="text-xs text-muted-foreground">Morning and Night forecasts</p></CardContent></Card>
      <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Estimated sales value</p><p className="mt-1 text-xl font-semibold">{peso(revenueTotal)}</p><p className="text-xs text-muted-foreground">Only when every row has a supported price snapshot</p></CardContent></Card>
    </div>

    <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><BarChart3 className="h-4 w-4" aria-hidden="true" />Predicted product demand by day</CardTitle><p className="text-xs text-muted-foreground">Data-driven estimates from approved Shift Reports. Select a product to compare Morning and Night demand.</p></CardHeader><CardContent>
      {products.length > 0 && <label className="mb-4 block max-w-sm text-xs">Product<select aria-label="Product for daily forecast chart" value={productId} onChange={event => onSelectProduct(event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm">{products.map(product => <option key={product.product_id} value={product.product_id}>{product.product_name}</option>)}</select></label>}
      {chartData.some(point => point.Morning != null || point.Night != null) ? <div className="h-72 min-w-0"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tick={{ fontSize: 11 }} /><YAxis allowDecimals tick={{ fontSize: 11 }} /><Tooltip /><Legend /><Line type="monotone" dataKey="Morning" stroke="hsl(var(--primary))" connectNulls={false} /><Line type="monotone" dataKey="Night" stroke="#0f766e" connectNulls={false} /></LineChart></ResponsiveContainer></div> : <p className="py-10 text-center text-sm text-muted-foreground">No daily product estimates are available to chart for this horizon.</p>}
    </CardContent></Card>

    <Card><CardHeader><CardTitle className="text-base">Predicted quantity by product</CardTitle><p className="text-xs text-muted-foreground">Totals include both shifts across the selected future horizon. Historical sales are actual approved-report product totals from the backend analysis window.</p></CardHeader><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[720px] text-sm"><thead className="bg-muted/50 text-left text-xs"><tr>{['Product','Predicted quantity','Approved sales in history','Projected trend','Estimated value'].map(label => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead><tbody>{products.map(product => <tr key={product.product_id} className="border-t"><td className="px-3 py-2 font-medium">{product.product_name}</td><td className="px-3 py-2">{product.predicted_quantity == null ? <span className="text-muted-foreground">Insufficient data ({product.known_row_count}/{product.rows.length} rows estimated)</span> : `${product.predicted_quantity} ${product.unit}`}</td><td className="px-3 py-2">{product.historical_quantity == null ? 'No product sales recorded' : `${product.historical_quantity} ${product.unit}`}</td><td className="px-3 py-2"><span className="inline-flex items-center gap-1">{product.trend === 'Increasing' ? <TrendingUp className="h-4 w-4 text-emerald-700" aria-hidden="true" /> : product.trend === 'Declining' ? <TrendingDown className="h-4 w-4 text-amber-700" aria-hidden="true" /> : null}{product.trend}</span></td><td className="px-3 py-2">{peso(product.estimated_revenue)}</td></tr>)}</tbody></table>{products.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No active products were returned for this bakery.</p>}</CardContent></Card>

    <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-4 w-4" aria-hidden="true" />Daily forecast details</CardTitle><p className="text-xs text-muted-foreground">Range is shown only when enough observations support the backend estimate. It is an approximation, not a guarantee.</p></CardHeader><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[760px] text-sm"><thead className="bg-muted/50 text-left text-xs"><tr>{['Future date','Shift','Predicted quantity','Historical observations','Forecast range','Method'].map(label => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead><tbody>{productRows.map((row, index) => <tr key={`${row.forecast_date}-${row.shift_type}-${index}`} className="border-t"><td className="px-3 py-2">{formatForecastDate(row.forecast_date)}</td><td className="px-3 py-2 capitalize">{row.shift_type}</td><td className="px-3 py-2 font-semibold">{row.forecast_qty == null ? 'Insufficient data' : `${row.forecast_qty} ${row.unit || ''}`}</td><td className="px-3 py-2">{row.sample_count ?? 0}</td><td className="px-3 py-2">{row.range ? `${row.range.lower}–${row.range.upper}` : 'Unavailable'}</td><td className="px-3 py-2">{row.method?.replaceAll('_', ' ') || row.status}</td></tr>)}</tbody></table>{rows.length > 0 && productRows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Select a product to view daily forecast details.</p>}</CardContent></Card>
  </section>;
}

export default function Forecasting() {
  const [horizon, setHorizon] = useState(7);
  const [selectedProductId, setSelectedProductId] = useState('');
  const forecastMutation = useMutation({
    mutationFn: /** @param {number} days */ days => requestDemandForecast(api, days),
    onSuccess: () => setSelectedProductId(''),
  });
  const assistantMutation = useMutation({ mutationFn: /** @param {number} days */ days => api.forecasting.aiRecommendations({ horizonDays: days }) });

  const changeHorizon = event => {
    setHorizon(Number(event.target.value));
    forecastMutation.reset();
    assistantMutation.reset();
    setSelectedProductId('');
  };
  const runForecast = () => forecastMutation.mutate(horizon);
  const runAssistant = () => assistantMutation.mutate(horizon);

  return <main className="mx-auto max-w-7xl space-y-5 p-5 md:p-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="font-sora text-xl font-bold tracking-tight md:text-2xl">Demand Forecasting</h1><p className="mt-1 text-sm text-muted-foreground">Data-driven product demand from approved Morning and Night Shift Reports.</p></div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Forecast horizon<select aria-label="Forecast horizon" value={horizon} onChange={changeHorizon} disabled={forecastMutation.isPending} className="mt-1 block h-10 min-w-36 rounded-md border bg-background px-3"><option value={7}>7 days</option><option value={14}>14 days</option><option value={30}>30 days</option></select></label>
        <Button type="button" onClick={runForecast} disabled={forecastMutation.isPending} className="min-w-36">{forecastMutation.isPending ? <><RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Running…</> : <><Play className="mr-2 h-4 w-4" aria-hidden="true" />Run Forecast</>}</Button>
      </div>
    </header>
    <p className="text-sm text-muted-foreground">Forecast horizon counts future bakery business dates. It does not change the approved-report history period used by the backend. POS sales are excluded from the forecast baseline.</p>
    {forecastMutation.isPending
      ? <ForecastRequestState status="loading" />
      : forecastMutation.isError
        ? <ForecastRequestState status="error" error={forecastMutation.error} onRetry={runForecast} />
        : forecastMutation.data
          ? <><ForecastResults data={forecastMutation.data} horizon={horizon} selectedProductId={selectedProductId} onSelectProduct={setSelectedProductId} /><ForecastAssistantPanel data={assistantMutation.data} error={assistantMutation.error} isPending={assistantMutation.isPending} onRun={runAssistant} disabled={!forecastMutation.data} /></>
          : <ForecastRequestState status="empty" />}
  </main>;
}
