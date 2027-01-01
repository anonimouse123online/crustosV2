import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search, Edit, Trash2, SendHorizonal, CheckCircle } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { format } from 'date-fns';

const STATUS_COLORS = {
  draft: 'bg-gray-100 text-gray-700 border-gray-200',
  submitted: 'bg-blue-100 text-blue-700 border-blue-200',
  confirmed: 'bg-purple-100 text-purple-700 border-purple-200',
  partially_received: 'bg-amber-100 text-amber-700 border-amber-200',
  received: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  cancelled: 'bg-red-100 text-red-700 border-red-200',
};

export default function PurchaseOrders() {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ supplier_id: '', supplier_name: '', order_date: format(new Date(), 'yyyy-MM-dd'), expected_delivery: '', notes: '', items: [], status: 'draft', po_number: '' });
  const [editId, setEditId] = useState(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: orders = [], isLoading } = useQuery({ queryKey: ['purchase_orders'], queryFn: () => api.entities.PurchaseOrder.list('-created_date') });
  const { data: suppliers = [] } = useQuery({ queryKey: ['suppliers'], queryFn: () => api.entities.Supplier.filter({ status: 'active' }) });
  const { data: ingredients = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => api.entities.Ingredient.filter({ status: 'active' }) });

  const saveMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => editId ? api.entities.PurchaseOrder.update(editId, data) : api.entities.PurchaseOrder.create(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['purchase_orders'] }); setShowModal(false); toast({ title: 'Purchase order saved' }); },
  });

  const updateStatus = async (order, status) => {
    const id = order.id;
    await api.entities.PurchaseOrder.update(id, { status });
    if (status === 'received') {
      qc.invalidateQueries({ queryKey: ['ingredients'] });
      qc.invalidateQueries({ queryKey: ['inventory_transactions'] });
    }
    qc.invalidateQueries({ queryKey: ['purchase_orders'] });
    toast({ title: `PO marked as ${status}` });
  };

  const addItemLine = () => setForm(f => ({ ...f, items: [...f.items, { ingredient_id: '', ingredient_name: '', quantity: '', unit: 'kg', unit_price: '', total_price: 0 }] }));
  const updateItem = (idx, field, val) => {
    setForm(f => ({
      ...f, items: f.items.map((item, i) => {
        if (i !== idx) return item;
        const updated = { ...item, [field]: val };
        if (field === 'quantity' || field === 'unit_price') {
          updated.total_price = (parseFloat(updated.quantity) || 0) * (parseFloat(updated.unit_price) || 0);
        }
        return updated;
      })
    }));
  };

  const totalAmount = form.items.reduce((sum, i) => sum + (i.total_price || 0), 0);
  const filtered = orders.filter(o => (o.supplier_name || '').toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-5 p-6 max-[639px]:p-3">
      <div className="flex items-center justify-between max-[639px]:flex-col max-[639px]:items-stretch max-[639px]:gap-3">
        <div>
          <h1 className="text-xl font-sora font-bold">Purchase Orders</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{orders.length} orders total</p>
        </div>
          <Button size="sm" className="max-[639px]:h-11 max-[639px]:w-full" onClick={() => { setForm({ supplier_id: '', supplier_name: '', order_date: format(new Date(), 'yyyy-MM-dd'), expected_delivery: '', notes: '', items: [], status: 'draft', po_number: '' }); setEditId(null); setShowModal(true); }}>
          <Plus className="w-4 h-4 mr-1.5" /> New PO
        </Button>
      </div>

      <div className="relative w-full max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search by supplier..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <Card className="min-w-0 border border-border">
        <CardContent className="p-0">
          <div className="max-[639px]:overflow-x-auto">
          <table className="w-full text-sm max-[639px]:min-w-[840px]">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {['PO Number', 'Supplier', 'Order Date', 'Expected', 'Amount', 'Status', 'Actions'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7}><div className="p-6 space-y-3">{Array(5).fill(0).map((_, i) => <div key={i} className="h-8 bg-muted animate-pulse rounded" />)}</div></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground text-sm">No purchase orders found</td></tr>
              ) : filtered.map(order => (
                <tr key={order.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-xs font-mono">{order.po_number || `PO-${order.id?.slice(-6)}`}</td>
                  <td className="px-4 py-3 font-medium">{order.supplier_name}</td>
                  <td className="px-4 py-3 text-xs">{order.order_date}</td>
                  <td className="px-4 py-3 text-xs">{order.expected_delivery || '—'}</td>
                  <td className="px-4 py-3 font-semibold text-primary">₱{(order.total_amount || 0).toFixed(2)}</td>
                  <td className="px-4 py-3"><Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[order.status]}`}>{order.status?.replace('_', ' ')}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      {order.status === 'draft' && <button onClick={() => updateStatus(order, 'submitted')} className="max-[639px]:min-h-10 max-[639px]:min-w-10 text-muted-foreground hover:text-blue-600" title="Submit"><SendHorizonal className="w-3.5 h-3.5" /></button>}
                      {order.status === 'submitted' && <button onClick={() => updateStatus(order, 'received')} className="max-[639px]:min-h-10 max-[639px]:min-w-10 text-muted-foreground hover:text-emerald-600" title="Mark Received"><CheckCircle className="w-3.5 h-3.5" /></button>}
                      <button onClick={() => { setForm({ ...order, items: order.items || [] }); setEditId(order.id); setShowModal(true); }} className="max-[639px]:min-h-10 max-[639px]:min-w-10 text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto max-[639px]:max-h-[calc(100dvh-1.5rem)] max-[639px]:w-[calc(100%-1.5rem)] max-[639px]:overflow-y-auto">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit PO' : 'New Purchase Order'}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3 max-[639px]:grid-cols-1 min-[420px]:max-[639px]:grid-cols-2">
              <div className="col-span-2">
                <Label className="text-xs">Supplier</Label>
                <Select value={form.supplier_name} onValueChange={v => { const s = suppliers.find(s => s.name === v); setForm(f => ({ ...f, supplier_name: v, supplier_id: s?.id || '' })); }}>
                <SelectTrigger className="mt-1 h-8 text-sm max-[639px]:h-11 max-[639px]:text-base"><SelectValue placeholder="Select supplier" /></SelectTrigger>
                  <SelectContent>{suppliers.map(s => <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Order Date</Label>
                <Input type="date" value={form.order_date} onChange={e => setForm(f => ({ ...f, order_date: e.target.value }))} className="mt-1 h-8 text-sm max-[639px]:h-11 max-[639px]:text-base" />
              </div>
              <div>
                <Label className="text-xs">Expected Delivery</Label>
                <Input type="date" value={form.expected_delivery || ''} onChange={e => setForm(f => ({ ...f, expected_delivery: e.target.value }))} className="mt-1 h-8 text-sm max-[639px]:h-11 max-[639px]:text-base" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs font-semibold uppercase tracking-wider">Order Items</Label>
                <Button variant="outline" size="sm" className="h-7 text-xs max-[639px]:h-10" onClick={addItemLine}><Plus className="w-3 h-3 mr-1" />Add Item</Button>
              </div>
              <div className="space-y-2">
                {form.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center max-[639px]:grid-cols-1">
                    <div className="col-span-4 max-[639px]:col-span-1">
                      <Select value={item.ingredient_name} onValueChange={v => { const ing = ingredients.find(i => i.name === v); updateItem(idx, 'ingredient_name', v); if (ing) { updateItem(idx, 'ingredient_id', ing.id); updateItem(idx, 'unit', ing.unit); } }}>
                      <SelectTrigger className="h-7 text-xs max-[639px]:h-11 max-[639px]:text-base"><SelectValue placeholder="Ingredient" /></SelectTrigger>
                        <SelectContent>{ingredients.map(i => <SelectItem key={i.id} value={i.name}>{i.name}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 max-[639px]:col-span-1"><Input type="number" placeholder="Qty" value={item.quantity} onChange={e => updateItem(idx, 'quantity', e.target.value)} className="h-7 text-xs max-[639px]:h-11 max-[639px]:text-base" /></div>
                    <div className="col-span-2 max-[639px]:col-span-1"><Input placeholder="Unit" value={item.unit} onChange={e => updateItem(idx, 'unit', e.target.value)} className="h-7 text-xs max-[639px]:h-11 max-[639px]:text-base" /></div>
                    <div className="col-span-2 max-[639px]:col-span-1"><Input type="number" placeholder="Price/unit" value={item.unit_price} onChange={e => updateItem(idx, 'unit_price', e.target.value)} className="h-7 text-xs max-[639px]:h-11 max-[639px]:text-base" /></div>
                    <div className="col-span-1 text-xs font-medium text-right max-[639px]:col-span-1">₱{(item.total_price || 0).toFixed(0)}</div>
                    <div className="col-span-1 text-right max-[639px]:col-span-1"><button onClick={() => setForm(f => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))} className="max-[639px]:min-h-10 max-[639px]:min-w-10 text-destructive"><Trash2 className="w-3.5 h-3.5" /></button></div>
                  </div>
                ))}
              </div>
              {form.items.length > 0 && (
                <div className="flex justify-end mt-3 pt-3 border-t border-border">
                  <p className="text-sm font-bold">Total: <span className="text-primary">₱{totalAmount.toFixed(2)}</span></p>
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="max-[639px]:flex-col-reverse max-[639px]:gap-2">
            <Button variant="outline" size="sm" className="max-[639px]:h-11 max-[639px]:w-full" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" className="max-[639px]:h-11 max-[639px]:w-full" onClick={() => saveMutation.mutate({ ...form, total_amount: totalAmount, po_number: form.po_number || `PO-${Date.now().toString().slice(-8)}` })} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save PO'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
