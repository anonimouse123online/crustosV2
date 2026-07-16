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

const CATEGORIES = ['bread', 'cake', 'pastry', 'beverage', 'bundle', 'service'];
const PRODUCT_TYPES = ['finished_good', 'composite', 'service', 'bundle', 'variable_weight'];
const UNITS = ['pcs', 'kg', 'g', 'L', 'ml', 'pack'];

const emptyForm = { name: '', sku: '', category: 'bread', product_type: 'finished_good', selling_price: '', cost_price: '', unit: 'pcs', shelf_life_days: '', reorder_point: '', safety_stock: '', status: 'active', description: '' };

export default function Products() {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: products = [], isLoading } = useQuery({
    queryKey: ['products'],
    queryFn: () => base44.entities.Product.list(),
  });

  const saveMutation = useMutation({
    mutationFn: (data) => editId ? base44.entities.Product.update(editId, data) : base44.entities.Product.create(data),
    onSuccess: () => { qc.invalidateQueries(['products']); setShowModal(false); toast({ title: editId ? 'Product updated' : 'Product created' }); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Product.delete(id),
    onSuccess: () => { qc.invalidateQueries(['products']); toast({ title: 'Product deleted' }); },
  });

  const filtered = products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()));

  const categoryColors = { bread: 'bg-amber-50 text-amber-700 border-amber-200', cake: 'bg-pink-50 text-pink-700 border-pink-200', pastry: 'bg-orange-50 text-orange-700 border-orange-200', beverage: 'bg-blue-50 text-blue-700 border-blue-200', bundle: 'bg-purple-50 text-purple-700 border-purple-200', service: 'bg-gray-50 text-gray-700 border-gray-200' };

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Products</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{products.length} products in catalog</p>
        </div>
        <div className="flex items-center gap-2">
          <ImportExport entityName="Product" queryKey={['products']} data={products} filename="products" columns={[
            { key: 'name' }, { key: 'sku' }, { key: 'barcode' }, { key: 'category' }, { key: 'product_type' },
            { key: 'selling_price', type: 'number' }, { key: 'cost_price', type: 'number' }, { key: 'unit' },
            { key: 'shelf_life_days', type: 'number' }, { key: 'reorder_point', type: 'number' }, { key: 'safety_stock', type: 'number' },
            { key: 'image_url' }, { key: 'status' }, { key: 'description' },
          ]} />
          <Button size="sm" onClick={() => { setForm(emptyForm); setEditId(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> Add Product
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search products..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <Card className="border border-border">
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {['Product', 'Category', 'Type', 'Selling Price', 'Unit', 'Status', ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7}><div className="p-6 space-y-3">{Array(5).fill(0).map((_, i) => <div key={i} className="h-8 bg-muted animate-pulse rounded" />)}</div></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground text-sm">No products found</td></tr>
              ) : filtered.map(product => (
                <tr key={product.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-medium">{product.name}</p>
                      {product.sku && <p className="text-xs text-muted-foreground">{product.sku}</p>}
                    </div>
                  </td>
                  <td className="px-4 py-3"><Badge variant="outline" className={`text-[10px] ${categoryColors[product.category] || ''}`}>{product.category}</Badge></td>
                  <td className="px-4 py-3 text-xs capitalize text-muted-foreground">{product.product_type?.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 font-semibold text-primary">₱{product.selling_price?.toFixed(2)}</td>
                  <td className="px-4 py-3 text-xs">{product.unit}</td>
                  <td className="px-4 py-3"><Badge variant="outline" className={product.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]' : 'text-[10px]'}>{product.status}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <button onClick={() => { setForm({ ...product }); setEditId(product.id); setShowModal(true); }} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                      <button onClick={() => deleteMutation.mutate(product.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit Product' : 'New Product'}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="col-span-2">
              <Label className="text-xs">Name</Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">SKU</Label>
              <Input value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Barcode</Label>
              <Input value={form.barcode || ''} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Selling Price</Label>
              <Input type="number" value={form.selling_price} onChange={e => setForm(f => ({ ...f, selling_price: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Cost Price</Label>
              <Input type="number" value={form.cost_price || ''} onChange={e => setForm(f => ({ ...f, cost_price: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Category</Label>
              <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Product Type</Label>
              <Select value={form.product_type} onValueChange={v => setForm(f => ({ ...f, product_type: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{PRODUCT_TYPES.map(t => <SelectItem key={t} value={t} className="capitalize">{t.replace(/_/g, ' ')}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Unit</Label>
              <Select value={form.unit} onValueChange={v => setForm(f => ({ ...f, unit: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{UNITS.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Shelf Life (days)</Label>
              <Input type="number" value={form.shelf_life_days || ''} onChange={e => setForm(f => ({ ...f, shelf_life_days: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => saveMutation.mutate({ ...form, selling_price: parseFloat(form.selling_price) || 0, cost_price: parseFloat(form.cost_price) || 0 })} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}