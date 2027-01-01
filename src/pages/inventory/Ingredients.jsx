import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { assignedBranchId, inventoryLoadErrorMessage } from '@/lib/branch-inventory';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search, Edit, Trash2, ClipboardCheck, AlertTriangle } from 'lucide-react';
import ImportExport from '@/components/ImportExport';

const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack', 'sack'];
const CATEGORIES = ['flour_starch', 'sweetener', 'fat_oil', 'dairy', 'egg', 'leavening', 'flavor', 'packaging', 'other'];
const emptyForm = { name: '', sku: '', category: 'other', unit: 'kg', cost_per_unit: '', reorder_point: '', safety_stock: '', max_stock: '', min_order_qty: '', lead_time_days: '', status: 'active' };
const statusLabels = { unverified: 'Unverified', threshold_missing: 'Threshold missing', out_of_stock: 'Out of stock', low_stock: 'Low stock', normal: 'Normal', inactive: 'Inactive' };
const statusStyles = { unverified: 'border-amber-300 bg-amber-50 text-amber-900', threshold_missing: 'border-amber-300 bg-amber-50 text-amber-900', out_of_stock: 'border-red-300 bg-red-50 text-red-800', low_stock: 'border-amber-300 bg-amber-50 text-amber-900', normal: 'border-emerald-300 bg-emerald-50 text-emerald-800', inactive: 'bg-muted text-muted-foreground' };

export default function Ingredients() {
  const { user } = useAuth();
  const selectedBranchId = assignedBranchId(user);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [reviewSetup, setReviewSetup] = useState(false);
  const [counts, setCounts] = useState({});
  const openingKeyRef = useRef(null);
  const { toast } = useToast();
  const canManage = ['admin', 'manager', 'owner'].includes(user?.role);
  const queryClient = useQueryClient();


  const { data: ingredients = [], isLoading: ingredientsLoading } = useQuery({
    queryKey: ['ingredients'], queryFn: () => api.entities.Ingredient.list(),
  });
  const { data: branchInventory, isLoading: inventoryLoading, isError: inventoryError, error: inventoryLoadFailure, refetch: retryInventory } = useQuery({
    queryKey: ['branch-inventory', selectedBranchId], queryFn: () => api.inventory.branch(selectedBranchId), enabled: Boolean(selectedBranchId), retry: false,
  });

  const setupItems = useMemo(() => (branchInventory?.items || []).filter(item => item.stock_status === 'unverified' || !item.thresholds_complete), [branchInventory]);
  useEffect(() => {
    setReviewSetup(false);
    openingKeyRef.current = null;
    setCounts(Object.fromEntries(setupItems.map(item => [item.id, {
      quantity: '', reorder_point: item.default_reorder_point == null ? '' : String(item.default_reorder_point),
      safety_stock: item.safety_stock == null ? (item.default_safety_stock == null ? '' : String(item.default_safety_stock)) : String(item.safety_stock),
    }])));
  }, [selectedBranchId, setupItems]);

  const saveMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ data => editId ? api.entities.Ingredient.update(editId, data) : api.entities.Ingredient.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredients'] });
      queryClient.invalidateQueries({ queryKey: ['branch-inventory'] });
      setShowModal(false); setForm(emptyForm); setEditId(null);
      toast({ title: editId ? 'Ingredient updated' : 'Ingredient created' });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: /** @param {string} id */ id => api.entities.Ingredient.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['ingredients'] }); queryClient.invalidateQueries({ queryKey: ['branch-inventory'] }); toast({ title: 'Ingredient deleted' }); },
  });
  const openingMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} payload */ payload => api.inventory.opening(selectedBranchId, payload),
    onSuccess: () => {
      openingKeyRef.current = null;
      setSetupOpen(false); setReviewSetup(false);
      queryClient.invalidateQueries({ queryKey: ['branch-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['global-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['ingredients'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-overview'] });
      toast({ title: 'Opening stock verified', description: 'Branch balances and inventory warnings have been updated.' });
    },
    onError: error => toast({ title: 'Could not verify opening stock', description: error.message, variant: 'destructive' }),
  });

  const stockById = new Map((branchInventory?.items || []).map(item => [item.id, item]));
  const rows = ingredients.map(ingredient => {
    const stock = stockById.get(ingredient.id);
    return {
      ...ingredient,
      current_stock: stock?.current_stock ?? null,
      reorder_point: stock?.reorder_point ?? null,
      stock_status: ingredient.status !== 'active' ? 'inactive' : stock?.stock_status || 'unverified',
      stock_updated_at: stock?.last_updated_at || null,
      branch_stock_available: stock?.current_stock != null,
    };
  }).filter(ingredient => `${ingredient.name} ${ingredient.sku || ''}`.toLowerCase().includes(search.toLowerCase()));

  const validSetup = setupItems.length > 0 && setupItems.every(item => {
    const line = counts[item.id] || {};
    return line.quantity !== '' && Number.isFinite(Number(line.quantity)) && Number(line.quantity) >= 0
      && line.reorder_point !== '' && Number.isFinite(Number(line.reorder_point)) && Number(line.reorder_point) >= 0
      && line.safety_stock !== '' && Number.isFinite(Number(line.safety_stock)) && Number(line.safety_stock) >= 0;
  });

  const openEdit = ingredient => {
    const catalog = { ...ingredient };
    ['current_stock', 'branch_stock_available', 'branch_stock_reconciled', 'branch_reorder_point', 'branch_safety_stock', 'stock_updated_at'].forEach(key => delete catalog[key]);
    setForm({ ...emptyForm, ...catalog }); setEditId(ingredient.id); setShowModal(true);
  };
  const handleSave = () => {
    const data = /** @type {Record<string, any>} */ ({ ...form, cost_per_unit: Number(form.cost_per_unit) || 0, reorder_point: form.reorder_point === '' ? null : Number(form.reorder_point), safety_stock: form.safety_stock === '' ? null : Number(form.safety_stock), max_stock: form.max_stock === '' ? null : Number(form.max_stock), min_order_qty: form.min_order_qty === '' ? null : Number(form.min_order_qty), lead_time_days: form.lead_time_days === '' ? null : Number(form.lead_time_days) });
    if (!editId) data.sku = String(form.sku ?? '').trim() || null;
    delete data.current_stock;
    saveMutation.mutate(data);
  };
  const submitOpening = () => {
    if (!validSetup || !selectedBranchId) return;
    openingKeyRef.current ||= crypto.randomUUID();
    openingMutation.mutate({
      idempotency_key: openingKeyRef.current,
      lines: setupItems.map(item => ({
        ingredient_id: item.id, quantity: Number(counts[item.id].quantity), unit: item.unit,
        reorder_point: Number(counts[item.id].reorder_point), safety_stock: Number(counts[item.id].safety_stock),
      })),
    });
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl font-sora font-bold">Ingredients</h1><p className="mt-0.5 text-sm text-muted-foreground">Branch stock is shown only after a physical count has been verified.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {user?.operational_branch_name && <span className="text-sm text-muted-foreground">{user.operational_branch_name}</span>}
          {canManage && <ImportExport entityName="Ingredient" queryKey={['ingredients']} data={ingredients} filename="ingredients" columns={[{ key: 'name' }, { key: 'sku' }, { key: 'category' }, { key: 'unit' }, { key: 'cost_per_unit', type: 'number' }, { key: 'reorder_point', type: 'number' }, { key: 'safety_stock', type: 'number' }, { key: 'max_stock', type: 'number' }, { key: 'min_order_qty', type: 'number' }, { key: 'lead_time_days', type: 'number' }, { key: 'preferred_supplier_id' }, { key: 'status' }]} />}
          {canManage && <Button size="sm" onClick={() => { setForm(emptyForm); setEditId(null); setShowModal(true); }}><Plus className="mr-1.5 h-4 w-4" />Add Ingredient</Button>}
        </div>
      </div>

      {!selectedBranchId && <Card><CardContent className="p-4 text-sm">This account has no valid operational bakery assignment.</CardContent></Card>}
      {inventoryError && <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"><span className="text-destructive">{inventoryLoadErrorMessage(inventoryLoadFailure)}</span><Button variant="outline" size="sm" onClick={() => retryInventory()}>Retry</Button></CardContent></Card>}
      {branchInventory && <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['Low stock', branchInventory.low_stock], ['Out of stock', branchInventory.out_of_stock], ['Unverified', branchInventory.unverified], ['Setup complete', branchInventory.setup_complete ? 'Yes' : 'No']].map(([label, value]) => <Card key={label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{value}</p></CardContent></Card>)}
      </div>}
      {canManage && branchInventory && !branchInventory.setup_complete && <Card className="border-amber-300"><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 text-amber-700" /><span>Inventory setup required. Record verified opening stock for this bakery. Enter physical counts and confirm branch reorder and minimum stock levels. Unverified legacy quantities will not be copied.</span></div><Button size="sm" onClick={() => { setReviewSetup(false); setSetupOpen(true); }} disabled={inventoryLoading}><ClipboardCheck className="mr-1.5 h-4 w-4" />Set up stock ({setupItems.length})</Button></CardContent></Card>}

      <div className="relative max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" /><Input className="pl-9" placeholder="Search ingredients..." value={search} onChange={event => setSearch(event.target.value)} /></div>
      <Card><CardContent className="overflow-x-auto p-0">
        {ingredientsLoading || inventoryLoading ? <div className="p-6 text-sm text-muted-foreground">Loading branch inventory…</div> : <table className="w-full min-w-[850px] text-sm"><thead><tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wider text-muted-foreground">{['Name', 'Category', 'Unit', 'Verified stock', 'Reorder level', 'Status', 'Last inventory update', ''].map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>
          {rows.length ? rows.map(ingredient => <tr key={ingredient.id} className="border-b last:border-0 hover:bg-muted/30"><td className="px-4 py-3 font-medium">{ingredient.name}</td><td className="px-4 py-3 text-xs capitalize">{ingredient.category?.replace(/_/g, ' ') || '—'}</td><td className="px-4 py-3">{ingredient.unit}</td><td className="px-4 py-3">{ingredient.current_stock == null ? 'Unverified' : `${ingredient.current_stock} ${ingredient.unit}`}</td><td className="px-4 py-3">{ingredient.reorder_point == null ? 'Not configured' : `${ingredient.reorder_point} ${ingredient.unit}`}</td><td className="px-4 py-3"><Badge variant="outline" className={statusStyles[ingredient.stock_status]}>{statusLabels[ingredient.stock_status]}</Badge></td><td className="px-4 py-3 text-xs text-muted-foreground">{ingredient.stock_updated_at ? new Date(ingredient.stock_updated_at).toLocaleString() : 'Never verified'}</td><td className="px-4 py-3">{canManage && <div className="flex gap-2"><button aria-label={`Edit ${ingredient.name}`} onClick={() => openEdit(ingredient)} className="text-muted-foreground hover:text-primary"><Edit className="h-3.5 w-3.5" /></button><button aria-label={`Deactivate ${ingredient.name}`} onClick={() => deleteMutation.mutate(ingredient.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button></div>}</td></tr>) : <tr><td colSpan={8} className="py-10 text-center text-muted-foreground">No ingredients found.</td></tr>}
        </tbody></table>}
      </CardContent></Card>

      {canManage && <Dialog open={setupOpen} onOpenChange={open => { setSetupOpen(open); if (!open) setReviewSetup(false); }}><DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle>{reviewSetup ? 'Review opening stock counts' : `Opening stock setup · ${branchInventory?.branch?.name || ''}`}</DialogTitle></DialogHeader>
        {!reviewSetup ? <><p className="text-sm text-muted-foreground">Count each ingredient physically and enter the count in its catalog unit. This sets this branch’s opening balance; other branches and legacy stock are unchanged.</p><div className="space-y-3">{setupItems.map(item => <div key={item.id} className="grid gap-3 rounded-md border p-3 md:grid-cols-[minmax(130px,1.3fr)_100px_130px_130px] md:items-end"><div><p className="font-medium">{item.name}</p><p className="text-xs text-muted-foreground">Count unit: {item.unit}</p></div><div><Label htmlFor={`opening-${item.id}`}>Physical count ({item.unit})</Label><Input id={`opening-${item.id}`} type="number" min="0" step="0.0001" value={counts[item.id]?.quantity ?? ''} onChange={event => setCounts(current => ({ ...current, [item.id]: { ...current[item.id], quantity: event.target.value } }))} /></div><div><Label htmlFor={`reorder-${item.id}`}>Reorder level ({item.unit})</Label><Input id={`reorder-${item.id}`} type="number" min="0" step="0.0001" value={counts[item.id]?.reorder_point ?? ''} onChange={event => setCounts(current => ({ ...current, [item.id]: { ...current[item.id], reorder_point: event.target.value } }))} /></div><div><Label htmlFor={`safety-${item.id}`}>Minimum stock ({item.unit})</Label><Input id={`safety-${item.id}`} type="number" min="0" step="0.0001" value={counts[item.id]?.safety_stock ?? ''} onChange={event => setCounts(current => ({ ...current, [item.id]: { ...current[item.id], safety_stock: event.target.value } }))} /></div></div>)}</div><DialogFooter><Button variant="outline" onClick={() => setSetupOpen(false)}>Cancel</Button><Button onClick={() => setReviewSetup(true)} disabled={!validSetup}>Review counts</Button></DialogFooter></> : <><p className="text-sm text-muted-foreground">Confirm these physical counts for {branchInventory?.branch?.name}. Each count will be saved as a branch opening movement with your account and timestamp.</p><div className="max-h-[50vh] overflow-auto rounded-md border"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Ingredient</th><th className="p-2">Opening count</th><th className="p-2">Reorder</th><th className="p-2">Minimum</th></tr></thead><tbody>{setupItems.map(item => <tr key={item.id} className="border-b last:border-0"><td className="p-2">{item.name}</td><td className="p-2">{counts[item.id].quantity} {item.unit}</td><td className="p-2">{counts[item.id].reorder_point} {item.unit}</td><td className="p-2">{counts[item.id].safety_stock || '—'} {item.unit}</td></tr>)}</tbody></table></div><DialogFooter><Button variant="outline" onClick={() => setReviewSetup(false)}>Back</Button><Button onClick={submitOpening} disabled={openingMutation.isPending}>{openingMutation.isPending ? 'Saving counts…' : 'Confirm opening stock'}</Button></DialogFooter></>}
      </DialogContent></Dialog>}

      {canManage && <Dialog open={showModal} onOpenChange={setShowModal}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>{editId ? 'Edit Ingredient' : 'New Ingredient'}</DialogTitle></DialogHeader><div className="grid grid-cols-2 gap-3 py-2 max-[639px]:grid-cols-1">
        {[{ key: 'name', label: 'Name', colSpan: 2 }, { key: 'sku', label: 'SKU' }, { key: 'cost_per_unit', label: 'Cost per Unit', type: 'number' }, { key: 'reorder_point', label: 'Default Reorder Point', type: 'number' }, { key: 'safety_stock', label: 'Default Minimum Stock', type: 'number' }, { key: 'max_stock', label: 'Max Stock', type: 'number' }, { key: 'min_order_qty', label: 'Min Order Qty', type: 'number' }, { key: 'lead_time_days', label: 'Lead Time (days)', type: 'number' }].map(field => <div key={field.key} className={field.colSpan === 2 ? 'col-span-2' : ''}><Label className="text-xs">{field.label}</Label><Input type={field.type || 'text'} min={field.type === 'number' ? 0 : undefined} step={field.type === 'number' ? '0.0001' : undefined} value={form[field.key] ?? ''} onChange={event => setForm(value => ({ ...value, [field.key]: event.target.value }))} className="mt-1 h-8 text-sm" /></div>)}
        <div><Label className="text-xs">Unit</Label><Select value={form.unit} onValueChange={value => setForm(current => ({ ...current, unit: value }))}><SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger><SelectContent>{UNITS.map(unit => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}</SelectContent></Select></div>
        <div><Label className="text-xs">Category</Label><Select value={form.category} onValueChange={value => setForm(current => ({ ...current, category: value }))}><SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map(category => <SelectItem key={category} value={category}>{category.replace(/_/g, ' ')}</SelectItem>)}</SelectContent></Select></div>
        <p className="col-span-2 text-xs text-muted-foreground">Opening stock is entered and verified separately for each branch.</p>
      </div><DialogFooter><Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button><Button size="sm" onClick={handleSave} disabled={saveMutation.isPending}>{saveMutation.isPending ? 'Saving…' : 'Save'}</Button></DialogFooter></DialogContent></Dialog>}
    </div>
  );
}
