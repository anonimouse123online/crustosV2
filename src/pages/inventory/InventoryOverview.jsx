import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { assignedBranchId, inventoryLoadErrorMessage } from '@/lib/branch-inventory';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertTriangle, ClipboardCheck, Package, TrendingDown } from 'lucide-react';

export default function InventoryOverview() {
  const { user } = useAuth();
  const branchId = assignedBranchId(user);
  const { data: inventory, isLoading, isError, error, refetch } = useQuery({ queryKey: ['branch-inventory', branchId], queryFn: () => api.inventory.branch(branchId), enabled: Boolean(branchId), retry: false });
  const items = inventory?.items || [];
  const label = status => status?.replaceAll('_', ' ').replace(/\b\w/g, char => char.toUpperCase());

  return <div className="p-6 space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-sora font-bold">Inventory Overview</h1><p className="mt-0.5 text-sm text-muted-foreground">Verified stock and warning levels for {inventory?.branch?.name || user?.operational_branch_name || 'your assigned bakery'}.</p></div><div className="flex items-center gap-2"><Button asChild disabled={!branchId}><Link to="/inventory/ingredients"><ClipboardCheck className="mr-2 h-4 w-4" />Manage stock</Link></Button></div></header>
    {!branchId && <Card><CardContent className="p-5 text-sm">This account has no valid operational bakery assignment.</CardContent></Card>}
    {isError && <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm"><span className="text-destructive">{inventoryLoadErrorMessage(error)}</span><Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button></CardContent></Card>}
    {isLoading && <p className="text-sm text-muted-foreground">Loading branch inventory…</p>}
    {inventory && <>
      {!inventory.setup_complete && <Card className="border-amber-300 bg-amber-50/60"><CardContent className="flex gap-3 p-4 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" /><div><p className="font-medium">Inventory setup required. Record verified opening stock for this bakery.</p><p className="mt-1 text-muted-foreground">{inventory.unverified} active ingredient balances are unverified. Unverified balances are not treated as zero and are excluded from stock warnings. Record physical counts in Ingredients.</p></div></CardContent></Card>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[
        { label: 'Active ingredients', value: inventory.total_ingredients, icon: Package },
        { label: 'Low stock', value: inventory.low_stock, icon: TrendingDown },
        { label: 'Out of stock', value: inventory.out_of_stock, icon: AlertTriangle },
        { label: 'Unverified', value: inventory.unverified, icon: ClipboardCheck },
      ].map(stat => <Card key={stat.label}><CardContent className="flex items-center gap-3 p-4"><stat.icon className="h-4 w-4 text-primary" /><div><p className="text-xs text-muted-foreground">{stat.label}</p><p className="text-xl font-semibold">{stat.value}</p></div></CardContent></Card>)}</div>
      <Card><CardHeader><CardTitle className="text-base">Branch ingredient balances</CardTitle></CardHeader><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[700px] text-sm"><thead><tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wider text-muted-foreground">{['Ingredient', 'Verified stock', 'Reorder level', 'Minimum stock', 'Status', 'Last update'].map(item => <th className="px-4 py-3" key={item}>{item}</th>)}</tr></thead><tbody>{items.length ? items.map(item => <tr key={item.id} className="border-b last:border-0"><td className="px-4 py-3 font-medium">{item.name}</td><td className="px-4 py-3">{item.current_stock == null ? 'Unverified' : `${item.current_stock} ${item.unit}`}</td><td className="px-4 py-3">{item.reorder_point == null ? 'Not configured' : `${item.reorder_point} ${item.unit}`}</td><td className="px-4 py-3">{item.safety_stock == null ? 'Not configured' : `${item.safety_stock} ${item.unit}`}</td><td className="px-4 py-3"><Badge variant="outline">{label(item.stock_status)}</Badge></td><td className="px-4 py-3 text-xs text-muted-foreground">{item.last_updated_at ? new Date(item.last_updated_at).toLocaleString() : 'Never verified'}</td></tr>) : <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">No active ingredients are configured for this branch.</td></tr>}</tbody></table></CardContent></Card>
    </>}
  </div>;
}
