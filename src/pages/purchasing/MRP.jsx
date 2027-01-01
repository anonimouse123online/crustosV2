import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPrimitives';
import { AlertTriangle, ShoppingCart } from 'lucide-react';

const peso = value => value == null || !Number.isFinite(Number(value)) ? 'Incomplete' : new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value));

/** @typedef {{ ingredient_id: string, suggested_purchase_quantity: number|null, supplier_id: string|null }} IngredientRecommendation */
export default function MRP() {
  const { user } = useAuth();
  const { toast } = useToast();
  const client = useQueryClient();
  const [quantities, setQuantities] = useState({});
  const [operatingBudget, setOperatingBudget] = useState('');
  const [maximumPurchasingBudget, setMaximumPurchasingBudget] = useState('');
  const [budgetResult, setBudgetResult] = useState(null);
  const [supplierOverrides, setSupplierOverrides] = useState({});
  const query = useQuery({ queryKey: ['forecasting', '7'], queryFn: () => api.forecasting.overview({ days: 7 }), retry: false, staleTime: 30_000 });
  const suppliersQuery = useQuery({ queryKey: ['suppliers', 'active'], queryFn: () => api.entities.Supplier.filter({ status: 'active' }, 'name', 500), retry: false, staleTime: 60_000 });
  const recommendations = query.data?.ingredient_plan || [];
  const canCreateOrders = ['admin','owner','manager'].includes(user?.role);
  const canManagePlanning = ['admin','owner','manager'].includes(user?.role);
  const createOrder = useMutation({
    mutationFn: /** @param {IngredientRecommendation} ingredient */ async ingredient => {
      const quantity = Number(quantities[ingredient.ingredient_id] ?? ingredient.suggested_purchase_quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Enter a positive purchase quantity.');
      const supplierId = supplierOverrides[ingredient.ingredient_id] || ingredient.supplier_id;
      if (!supplierId) throw new Error('Select an existing active supplier before drafting the order.');
      return api.planning.createDraftPurchaseOrder({ idempotencyKey: crypto.randomUUID(), supplierId, items: [{ ingredientId: ingredient.ingredient_id, quantity }] });
    },
    onSuccess: async result => { await client.invalidateQueries({ queryKey: ['purchase_orders'] }); toast({ title: result.duplicate ? 'Existing draft order reopened' : 'Draft purchase order created', description: 'The order remains a draft. Nothing was submitted to a supplier or received into inventory.' }); },
    onError: error => toast({ title: 'Could not create purchase draft', description: error.message, variant: 'destructive' }),
  });
  const calculateBudget = useMutation({
    mutationFn: () => api.planning.calculateBudget({ operatingBudget: operatingBudget || null, maximumPurchasingBudget: maximumPurchasingBudget || null, revenueTarget: query.data?.proposed_week_forecast_revenue == null ? null : Number(query.data.proposed_week_forecast_revenue).toFixed(2) }),
    onSuccess: setBudgetResult,
    onError: error => toast({ title: 'Could not calculate budget', description: error.message, variant: 'destructive' }),
  });

  return <main className="mx-auto max-w-7xl space-y-5 p-5 md:p-6">
    <DashboardPageHeader title="Material Requirements & Purchasing" subtitle={`${query.data?.branch?.name || 'Assigned bakery'} · recipe-scaled needs and verified inventory only`} action={<Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>Refresh planning data</Button>} />
    {query.isLoading && <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Loading branch recipes, verified ingredient balances, incoming purchase orders, and approved sales history…</CardContent></Card>}
    {query.isError && <Card><CardContent role="alert" className="p-5 text-sm text-destructive">Could not load material requirements. {query.error?.message}<Button className="ml-2" size="sm" variant="outline" onClick={() => query.refetch()}>Retry</Button></CardContent></Card>}
    {query.data && <>
      {suppliersQuery.isError && <p role="alert" className="text-sm text-destructive">Could not load the active supplier list. Draft purchase orders will remain unavailable until it can be reloaded.</p>}
      <section className="grid gap-3 sm:grid-cols-3"><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Ingredients with recipe demand</p><p className="mt-1 text-2xl font-semibold">{recommendations.length}</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Verified shortages</p><p className="mt-1 text-2xl font-semibold">{recommendations.filter(item => item.shortage > 0).length}</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Estimated purchase cost</p><p className="mt-1 text-2xl font-semibold">{recommendations.some(item => item.estimated_total_cost == null) ? 'Incomplete' : peso(recommendations.reduce((sum,item) => sum + item.estimated_total_cost,0))}</p></CardContent></Card></section>
      {query.data.data_warnings?.length > 0 && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><div className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" />Planning data needs review</div><ul className="list-inside list-disc space-y-1">{query.data.data_warnings.slice(0,8).map((item,index) => <li key={index}>{item}</li>)}</ul></div>}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Seven-day ingredient requirements</CardTitle>
          <p className="text-xs text-muted-foreground">Shortages use recipe demand, verified branch stock, safety stock, and open purchase orders. Draft recommendations for a preferred supplier or choose an active supplier.</p>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[1150px] text-sm">
            <thead className="bg-muted/50 text-left text-xs"><tr>{['Ingredient','Required','Usable stock','Incoming','Safety stock','Shortage','Order qty','Unit cost','Est. total','Supplier','Action'].map(label => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead>
            <tbody>{recommendations.map(item => <tr key={item.ingredient_id} className="border-t">
              <td className="px-3 py-2 font-medium">{item.ingredient_name}</td>
              <td className="px-3 py-2">{item.required_quantity} {item.unit}</td>
              <td className="px-3 py-2">{item.usable_stock == null ? <Badge variant="outline">Unverified</Badge> : `${item.usable_stock} ${item.unit}`}</td>
              <td className="px-3 py-2">{item.expected_incoming ?? 0} {item.unit}</td>
              <td className="px-3 py-2">{item.safety_stock == null ? 'Unverified' : `${item.safety_stock} ${item.unit}`}</td>
              <td className="px-3 py-2">{item.shortage == null ? 'Not calculated' : `${item.shortage} ${item.unit}`}</td>
              <td className="px-3 py-2"><Input aria-label={`Purchase quantity for ${item.ingredient_name}`} type="number" min="0" step="0.0001" disabled={item.suggested_purchase_quantity == null || item.suggested_purchase_quantity === 0} value={quantities[item.ingredient_id] ?? item.suggested_purchase_quantity ?? ''} onChange={event => setQuantities(current => ({ ...current, [item.ingredient_id]: event.target.value }))} className="max-w-28" /></td>
              <td className="px-3 py-2">{peso(item.estimated_unit_cost)}</td>
              <td className="px-3 py-2">{peso(item.estimated_total_cost)}</td>
              <td className="px-3 py-2"><label className="sr-only" htmlFor={`supplier-${item.ingredient_id}`}>Supplier for {item.ingredient_name}</label><select id={`supplier-${item.ingredient_id}`} aria-label={`Supplier for ${item.ingredient_name}`} value={supplierOverrides[item.ingredient_id] ?? item.supplier_id ?? ''} disabled={Boolean(item.supplier_id)} onChange={event => setSupplierOverrides(current => ({ ...current, [item.ingredient_id]: event.target.value }))} className="h-9 min-w-40 rounded-md border bg-background px-2 text-xs"><option value="">{suppliersQuery.isLoading ? 'Loading suppliers…' : 'Choose supplier'}</option>{(suppliersQuery.data || []).map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></td>
              <td className="px-3 py-2"><Button size="sm" variant="outline" disabled={!canCreateOrders || !(supplierOverrides[item.ingredient_id] || item.supplier_id) || !item.shortage || createOrder.isPending} onClick={() => createOrder.mutate(item)}><ShoppingCart className="mr-1.5 h-4 w-4" />Draft PO</Button></td>
            </tr>)}</tbody>
          </table>
          {recommendations.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No recipe-linked ingredient requirements were found. Configure product recipes and verified branch stock to calculate purchasing needs.</p>}
        </CardContent>
      </Card>
      {canManagePlanning && <Card><CardHeader><CardTitle className="text-base">Weekly operating budget</CardTitle><p className="text-xs text-muted-foreground">Cash collected, reported revenue, purchases, and estimated profit are separate measures. User-entered budget limits are not stored.</p></CardHeader><CardContent className="space-y-4"><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Operating budget<Input type="number" min="0" step="0.01" value={operatingBudget} onChange={event => setOperatingBudget(event.target.value)} className="mt-1" /></label><label className="text-sm">Maximum replenishment budget<Input type="number" min="0" step="0.01" value={maximumPurchasingBudget} onChange={event => setMaximumPurchasingBudget(event.target.value)} className="mt-1" /></label></div><Button onClick={() => calculateBudget.mutate()} disabled={calculateBudget.isPending || !canManagePlanning}>{calculateBudget.isPending ? 'Calculating…' : 'Calculate weekly budget'}</Button>{budgetResult?.budget && <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4"><p className="text-sm">Previous week revenue<b className="mt-1 block">{peso(budgetResult.previous_week?.revenue)}</b></p><p className="text-sm">Previous week cash collected<b className="mt-1 block">{peso(budgetResult.previous_week?.cash_collected)}</b></p><p className="text-sm">Next week estimated revenue<b className="mt-1 block">{peso(budgetResult.budget.proposed_revenue)}</b></p><p className="text-sm">Known-cost profit estimate<b className="mt-1 block">{peso(budgetResult.budget.estimated_profit_after_known_costs)}</b></p><p className="text-sm">Minimum known budget gap<b className="mt-1 block">{peso(budgetResult.budget.operating_budget_shortfall)}</b></p><p className="text-sm">Purchasing limit shortfall<b className="mt-1 block">{peso(budgetResult.budget.purchase_budget_shortfall)}</b></p><p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">{budgetResult.assumptions?.join(' ')}</p></div>}</CardContent></Card>}
      {!canCreateOrders && <p className="text-xs text-muted-foreground">Your role can view purchasing recommendations; manager approval is required to create a draft purchase order.</p>}
    </>}
  </main>;
}
