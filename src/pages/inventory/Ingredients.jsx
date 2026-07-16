import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search, Edit, Trash2 } from 'lucide-react';
import ImportExport from '@/components/ImportExport';
import { useToast } from '@/components/ui/use-toast';

const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack', 'sack'];
const CATEGORIES = ['flour_starch', 'sweetener', 'fat_oil', 'dairy', 'egg', 'leavening', 'flavor', 'packaging', 'other'];

const emptyForm = { name: '', sku: '', category: 'other', unit: 'kg', cost_per_unit: '', current_stock: 0, reorder_point: '', safety_stock: '', max_stock: '', min_order_qty: '', lead_time_days: '', status: 'active' };

export default function Ingredients() {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: ingredients = [], isLoading } = useQuery({
    queryKey: ['ingredients'],
    queryFn: () => base44.entities.Ingredient.list(),
  });

  const saveMutation = useMutation({
    mutationFn: (data) => editId ? base44.entities.Ingredient.update(editId, data) : base44.entities.Ingredient.create(data),
    onSuccess: () => {
      qc.invalidateQueries(['ingredients']);
      setShowModal(false);
      setForm(emptyForm);
      setEditId(null);
      toast({ title: editId ? 'Ingredient updated' : 'Ingredient created' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Ingredient.delete(id),
    onSuccess: () => { qc.invalidateQueries(['ingredients']); toast({ title: 'Ingredient deleted' }); },
  });

  const openEdit = (ingredient) => {
    setForm({ ...ingredient });
    setEditId(ingredient.id);
    setShowModal(true);
  };

  const handleSave = () => {
    const data = { ...form, cost_per_unit: parseFloat(form.cost_per_unit) || 0, current_stock: parseFloat(form.current_stock) || 0, reorder_point: parseFloat(form.reorder_point) || 0, safety_stock: parseFloat(form.safety_stock) || 0, max_stock: parseFloat(form.max_stock) || 0, min_order_qty: parseFloat(form.min_order_qty) || 0, lead_time_days: parseFloat(form.lead_time_days) || 0 };
    saveMutation.mutate(data);
  };

  const filtered = ingredients.filter(i => i.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Ingredients</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{ingredients.length} ingredients tracked</p>
        </div>
        <div className="flex items-center gap-2">
          <ImportExport entityName="Ingredient" queryKey={['ingredients']} data={ingredients} filename="ingredients" columns={[
            { key: 'name' }, { key: 'sku' }, { key: 'category' }, { key: 'unit' }, { key: 'cost_per_unit', type: 'number' },
            { key: 'current_stock', type: 'number' }, { key: 'reorder_point', type: 'number' }, { key: 'safety_stock', type: 'number' },
            { key: 'max_stock', type: 'number' }, { key: 'min_order_qty', type: 'number' }, { key: 'lead_time_days', type: 'number' },
            { key: 'preferred_supplier_id' }, { key: 'status' },
          ]} />
          <Button size="sm" onClick={() => { setForm(emptyForm); setEditId(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> Add Ingredient
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search ingredients..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <Card className="border border-border">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">{Array(5).fill(0).map((_, i) => <div key={i} className="h-10 bg-muted animate-pulse rounded" />)}</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  {['Name', 'Category', 'Unit', 'Current Stock', 'Reorder Point', 'Cost/Unit', 'Status', ''].map(h => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-10 text-muted-foreground text-sm">No ingredients found</td></tr>
                ) : filtered.map(ingredient => (
                  <tr key={ingredient.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 font-medium">{ingredient.name}</td>
                    <td className="px-4 py-3"><span className="capitalize text-xs text-muted-foreground">{ingredient.category?.replace(/_/g, ' ')}</span></td>
                    <td className="px-4 py-3 text-xs">{ingredient.unit}</td>
                    <td className="px-4 py-3">
                      <span className={`font-semibold ${ingredient.current_stock <= (ingredient.safety_stock || 0) ? 'text-red-600' : ingredient.current_stock <= (ingredient.reorder_point || 0) ? 'text-amber-600' : 'text-foreground'}`}>
                        {ingredient.current_stock}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">{ingredient.reorder_point || '—'}</td>
                    <td className="px-4 py-3 text-xs">₱{ingredient.cost_per_unit?.toFixed(2) || '0.00'}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className={ingredient.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-muted text-muted-foreground'}>
                        {ingredient.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <button onClick={() => openEdit(ingredient)} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                        <button onClick={() => deleteMutation.mutate(ingredient.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit Ingredient' : 'New Ingredient'}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            {[
              { key: 'name', label: 'Name', colSpan: 2 },
              { key: 'sku', label: 'SKU' },
              { key: 'cost_per_unit', label: 'Cost per Unit', type: 'number' },
              { key: 'current_stock', label: 'Current Stock', type: 'number' },
              { key: 'reorder_point', label: 'Reorder Point', type: 'number' },
              { key: 'safety_stock', label: 'Safety Stock', type: 'number' },
              { key: 'max_stock', label: 'Max Stock', type: 'number' },
              { key: 'min_order_qty', label: 'Min Order Qty', type: 'number' },
              { key: 'lead_time_days', label: 'Lead Time (days)', type: 'number' },
            ].map(field => (
              <div key={field.key} className={field.colSpan === 2 ? 'col-span-2' : ''}>
                <Label className="text-xs">{field.label}</Label>
                <Input type={field.type || 'text'} value={form[field.key] || ''} onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
            ))}
            <div>
              <Label className="text-xs">Unit</Label>
              <Select value={form.unit} onValueChange={v => setForm(f => ({ ...f, unit: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{UNITS.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Category</Label>
              <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c} className="capitalize">{c.replace(/_/g, ' ')}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={handleSave} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}