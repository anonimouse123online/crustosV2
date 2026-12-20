import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/api/client';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPrimitives';
import { ClipboardList, Factory, TrendingUp } from 'lucide-react';

/** @typedef {{ product_id: string, recipe_id?: string|null, product_unit?: string, forecasted_demand: number|null, recommended_production: number|null, available_stock: number|null, stock_basis?: string, scheduled_production?: number, reason: string }} ProductionSuggestion */
export default function AISuggestions() {
  const [quantities, setQuantities] = useState({});
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const forecastQuery = useQuery({
    queryKey: ['forecasting', '1'],
    queryFn: () => api.forecasting.overview({ days: 1 }),
    retry: false,
    staleTime: 30_000,
  });
  const recommendations = forecastQuery.data?.production || [];
  const createDraft = useMutation({
    mutationFn: /** @param {ProductionSuggestion} row */ row => {
      const quantity = Number(quantities[row.product_id] ?? row.recommended_production);
      if (!Number.isFinite(quantity) || quantity < 0) throw new Error('Enter a valid non-negative quantity.');
      if (!forecastQuery.data?.forecasts?.length) throw new Error('A forecast date is unavailable.');
      return api.entities.ProductionOrder.create({
        product_id: row.product_id,
        recipe_id: row.recipe_id || undefined,
        planned_quantity: quantity,
        unit: row.product_unit || 'pcs',
        planned_date: forecastQuery.data.forecasts[0].forecast_date,
        status: 'draft',
        notes: `Review-first deterministic production suggestion. Forecast demand ${row.forecasted_demand ?? 'unavailable'}; verify stock, recipe, ingredients, and capacity before scheduling.`,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['production_orders'] });
      toast({ title: 'Draft production order created', description: 'It remains a draft. No production was scheduled and no inventory was deducted.' });
    },
    onError: error => toast({ title: 'Could not create draft order', description: error.message, variant: 'destructive' }),
  });

  return <main className="mx-auto max-w-6xl space-y-5 p-5 md:p-6">
    <DashboardPageHeader
      title="Production Planning Suggestions"
      subtitle={`${forecastQuery.data?.branch?.name || 'Assigned bakery'} · deterministic estimates from approved Morning and Night Shift Reports`}
      action={<Button asChild variant="outline"><Link to="/forecasting"><TrendingUp className="mr-2 h-4 w-4" />View full forecasts</Link></Button>}
    />
    <p className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
      Suggestions use approved sales history and verified stock only. Missing data stays unknown. Review each quantity and explicitly create a draft; this page does not call AI, schedule production, or deduct inventory.
    </p>
    {forecastQuery.isLoading && <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Loading approved bakery sales history…</CardContent></Card>}
    {forecastQuery.isError && <Card><CardContent role="alert" className="p-5 text-sm text-destructive">Could not load production suggestions. {forecastQuery.error?.message}<Button className="ml-2" size="sm" variant="outline" onClick={() => forecastQuery.refetch()}>Retry</Button></CardContent></Card>}
    {forecastQuery.data && <>
      {forecastQuery.data.data_warnings?.length > 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">Review planning data</p><ul className="mt-2 list-inside list-disc space-y-1">{forecastQuery.data.data_warnings.slice(0, 8).map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
      <section className="space-y-3">
        {recommendations.map(row => <Card key={row.product_id}>
          <CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="flex items-center gap-2 text-base"><Factory className="h-4 w-4" />{row.product_name}</CardTitle><Badge variant="outline">{row.recipe_available ? 'Recipe configured' : 'Recipe missing'}</Badge></div></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-[1fr_150px_180px_auto] md:items-end">
            <div className="space-y-1 text-sm"><p>{row.reason}</p><p className="text-xs text-muted-foreground">Tomorrow demand: {row.forecasted_demand ?? 'Insufficient data'} {row.product_unit || ''} · Stock: {row.available_stock == null ? `Unknown (${row.stock_basis?.replaceAll('_', ' ') || 'unverified'})` : `${row.available_stock} ${row.product_unit || ''}`} · Scheduled: {row.scheduled_production ?? 0}</p><p className="text-xs text-muted-foreground">Recipe-scaled weekly ingredient cost: {row.estimated_weekly_production_cost == null ? 'Incomplete' : new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(row.estimated_weekly_production_cost)}</p></div>
            <div className="text-sm">Recommended<b className="mt-1 block text-lg">{row.recommended_production ?? 'Unavailable'} {row.product_unit || ''}</b></div>
            <label className="text-xs">Reviewed draft quantity<Input aria-label={`Reviewed draft quantity for ${row.product_name}`} type="number" min="0" step="1" value={quantities[row.product_id] ?? row.recommended_production ?? ''} onChange={event => setQuantities(current => ({ ...current, [row.product_id]: event.target.value }))} className="mt-1" /></label>
            <Button variant="outline" disabled={createDraft.isPending || row.recommended_production == null || !forecastQuery.data.forecasts?.length} onClick={() => createDraft.mutate(row)}><ClipboardList className="mr-2 h-4 w-4" />Create draft order</Button>
          </CardContent>
        </Card>)}
        {!recommendations.length && <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-center"><TrendingUp className="h-8 w-8 text-muted-foreground" /><p className="text-sm font-medium">No active products are available for planning.</p></CardContent></Card>}
      </section>
    </>}
  </main>;
}
