import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPrimitives';
import { AlertTriangle, CalendarDays, RefreshCw, TrendingUp } from 'lucide-react';

const quantity = (value, unit = '') => value == null || !Number.isFinite(Number(value))
  ? 'Unavailable'
  : `${Number(value).toLocaleString('en-PH', { maximumFractionDigits: 4 })}${unit ? ` ${unit}` : ''}`;

const stockBasisLabel = basis => ({
  approved_shift_count_plus_later_inventory_ledger: 'Latest approved count and later product ledger',
  no_approved_count: 'No approved finished-product count',
  count_time_missing: 'Approved count time is unavailable',
  ledger_below_zero: 'Product ledger is below zero',
  unavailable: 'Unavailable',
}[basis] || String(basis || 'Unavailable').replaceAll('_', ' '));

const formatBusinessDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'next business day';
  return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric' })
    .format(new Date(`${value}T12:00:00.000Z`));
};

export default function AISuggestions() {
  const forecastQuery = useQuery({
    queryKey: ['forecasting', '1'],
    queryFn: () => api.forecasting.overview({ days: 1 }),
    retry: false,
    staleTime: 30_000,
  });
  const recommendations = forecastQuery.data?.production || [];
  const ingredientPlan = forecastQuery.data?.ingredient_plan || [];
  const ingredientById = new Map(ingredientPlan.map(item => [item.ingredient_id, item]));
  const businessDate = formatBusinessDate(forecastQuery.data?.forecasts?.[0]?.forecast_date);

  return <main className="mx-auto w-full max-w-6xl min-w-0 space-y-5 p-3 sm:p-5 md:p-6">
    <DashboardPageHeader
      title="AI Suggestions"
      subtitle={`${forecastQuery.data?.branch?.name || 'Assigned bakery'} · daily bake recommendations for ${businessDate}`}
      action={<Button asChild variant="outline"><Link to="/forecasting"><TrendingUp className="mr-2 h-4 w-4" />View full forecasts</Link></Button>}
    />

    <p className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
      Recommendations use the next business day forecast, the latest available finished-product stock, linked Recipes &amp; BOM, and the existing verified ingredient plan. Review them with the bakery team; this page is view-only and does not create orders or change inventory.
    </p>

    {forecastQuery.isLoading && <Card><CardContent className="p-6 text-center text-sm text-muted-foreground"><RefreshCw className="mr-2 inline h-4 w-4 animate-spin" aria-hidden="true" />Loading forecast, recipes, and inventory context…</CardContent></Card>}
    {forecastQuery.isError && <Card><CardContent role="alert" className="p-5 text-sm text-destructive">Could not load daily bake recommendations. {forecastQuery.error?.message}<Button className="ml-2" size="sm" variant="outline" onClick={() => forecastQuery.refetch()}>Retry</Button></CardContent></Card>}

    {forecastQuery.data && <>
      {forecastQuery.data.data_warnings?.length > 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><div className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true" />Planning data to review</div><ul className="list-inside list-disc space-y-1">{forecastQuery.data.data_warnings.slice(0, 8).map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul></div>}

      <section className="space-y-3" aria-label="Daily bake recommendations">
        <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" /><h2 className="text-sm font-semibold">Bake recommendations for {businessDate}</h2></div>
        {recommendations.map(row => {
          const recipeIngredients = row.recipe_ingredients || [];
          return <Card key={row.product_id} className="min-w-0">
            <CardHeader className="pb-3">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <CardTitle className="min-w-0 truncate text-base">{row.product_name}</CardTitle>
                <Badge variant="outline">{row.recipe_available ? 'Recipe configured' : 'Recipe unavailable'}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Forecast demand</p><p className="mt-1 text-lg font-semibold">{quantity(row.forecasted_demand, row.product_unit)}</p></div>
                <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Latest finished-product stock</p><p className="mt-1 text-lg font-semibold">{quantity(row.available_stock, row.product_unit)}</p><p className="mt-1 text-xs text-muted-foreground">{stockBasisLabel(row.stock_basis)}</p></div>
                <div className="rounded-md border border-primary/30 bg-primary/5 p-3"><p className="text-xs text-muted-foreground">Suggested bake</p><p className="mt-1 text-lg font-semibold">{quantity(row.recommended_production, row.product_unit)}</p><p className="mt-1 text-xs text-muted-foreground">Forecast demand less latest finished stock</p></div>
              </div>
              <p className="text-sm text-muted-foreground">{row.reason}</p>
              {row.recipe_available && recipeIngredients.length > 0 && <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recipe ingredient readiness · 7-day plan</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {recipeIngredients.map(ingredient => {
                    const stock = ingredientById.get(ingredient.ingredient_id);
                    const verified = stock?.usable_stock != null;
                    const hasShortage = stock?.shortage != null && stock.shortage > 0;
                    return <div key={ingredient.ingredient_id} className="min-w-0 rounded-md border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{ingredient.ingredient_name}</span><Badge variant={verified ? 'outline' : 'secondary'}>{verified ? (hasShortage ? 'Shortage' : 'Verified') : 'Unverified'}</Badge></div>
                      <p className="mt-1 text-xs text-muted-foreground">Weekly recipe need: {quantity(ingredient.required_quantity, ingredient.unit)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Verified stock: {verified ? quantity(stock.usable_stock, stock.unit) : 'Not available'} · Open incoming: {stock ? quantity(stock.expected_incoming, stock.unit) : 'Unavailable'}</p>
                      {hasShortage && <p className="mt-1 text-xs font-medium text-amber-800">Weekly shortage: {quantity(stock.shortage, stock.unit)}</p>}
                    </div>;
                  })}
                </div>
              </div>}
              {row.recipe_available && recipeIngredients.length === 0 && <p className="text-sm text-muted-foreground">Recipe-linked ingredient requirements are unavailable for this recommendation.</p>}
              {!row.recipe_available && <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">No usable active recipe is available for this product, so ingredient readiness cannot be assessed.</p>}
            </CardContent>
          </Card>;
        })}
        {!recommendations.length && <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No active products are available for daily bake recommendations.</CardContent></Card>}
      </section>
    </>}
  </main>;
}
