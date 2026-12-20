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
import { Plus, Search, Edit, Play, CheckCircle, Sparkles } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { format } from 'date-fns';

const STATUS_COLORS = {
  draft: 'bg-gray-100 text-gray-700 border-gray-200',
  scheduled: 'bg-blue-100 text-blue-700 border-blue-200',
  in_progress: 'bg-amber-100 text-amber-700 border-amber-200',
  completed: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  cancelled: 'bg-red-100 text-red-700 border-red-200',
};

const emptyForm = { product_name: '', planned_quantity: '', unit: 'pcs', planned_date: format(new Date(), 'yyyy-MM-dd'), notes: '', status: 'draft' };

export default function ProductionOrders() {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['production_orders'],
    queryFn: () => api.entities.ProductionOrder.list('-created_date'),
  });
  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: () => api.entities.Product.filter({ status: 'active' }),
  });

  const saveMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => editId ? api.entities.ProductionOrder.update(editId, data) : api.entities.ProductionOrder.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['production_orders'] });
      setShowModal(false);
      setForm(emptyForm);
      setEditId(null);
      toast({ title: editId ? 'Order updated' : 'Production order created' });
    },
  });

  const updateStatus = async (id, status) => {
    await api.entities.ProductionOrder.update(id, { status });
    qc.invalidateQueries({ queryKey: ['production_orders'] });
    toast({ title: `Order marked as ${status}` });
  };

  const filtered = orders.filter(o => (o.product_name || '').toLowerCase().includes(search.toLowerCase()));

  const stats = {
    draft: orders.filter(o => o.status === 'draft').length,
    scheduled: orders.filter(o => o.status === 'scheduled').length,
    in_progress: orders.filter(o => o.status === 'in_progress').length,
    completed: orders.filter(o => o.status === 'completed').length,
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Production Orders</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{orders.length} orders total</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => window.location.href = '/production/ai-suggestions'}>
            <Sparkles className="w-4 h-4 mr-1.5 text-primary" /> AI Suggestions
          </Button>
          <Button size="sm" onClick={() => { setForm(emptyForm); setEditId(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> New Order
          </Button>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-4 gap-3">
        {Object.entries(stats).map(([status, count]) => (
          <Card key={status} className="border border-border">
            <CardContent className="p-3 text-center">
              <p className="text-xl font-bold font-sora">{count}</p>
              <p className="text-xs text-muted-foreground capitalize">{status.replace('_', ' ')}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search orders..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <Card className="border border-border">
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {['Order #', 'Product', 'Planned Qty', 'Date', 'Status', 'AI', 'Actions'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7}><div className="p-6 space-y-3">{Array(5).fill(0).map((_, i) => <div key={i} className="h-8 bg-muted animate-pulse rounded" />)}</div></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground text-sm">No production orders found</td></tr>
              ) : filtered.map(order => (
                <tr key={order.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-xs font-mono text-muted-foreground">{order.order_number || `PO-${order.id?.slice(-6)}`}</td>
                  <td className="px-4 py-3 font-medium">{order.product_name}</td>
                  <td className="px-4 py-3">{order.planned_quantity} {order.unit}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{order.planned_date}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[order.status]}`}>{order.status?.replace('_', ' ')}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    {order.ai_suggested && <Sparkles className="w-3.5 h-3.5 text-primary" />}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      {order.status === 'draft' && <button onClick={() => updateStatus(order.id, 'in_progress')} className="text-muted-foreground hover:text-blue-600" title="Start"><Play className="w-3.5 h-3.5" /></button>}
                      {order.status === 'in_progress' && <button onClick={() => updateStatus(order.id, 'completed')} className="text-muted-foreground hover:text-emerald-600" title="Complete"><CheckCircle className="w-3.5 h-3.5" /></button>}
                      <button onClick={() => { setForm({ ...order }); setEditId(order.id); setShowModal(true); }} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit Production Order' : 'New Production Order'}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs">Product</Label>
              <Select value={form.product_name} onValueChange={v => {
                const p = products.find(p => p.name === v);
                setForm(f => ({ ...f, product_name: v, product_id: p?.id, unit: p?.unit || 'pcs' }));
              }}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue placeholder="Select product" /></SelectTrigger>
                <SelectContent>{products.map(p => <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Planned Quantity</Label>
                <Input type="number" value={form.planned_quantity} onChange={e => setForm(f => ({ ...f, planned_quantity: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
              <div>
                <Label className="text-xs">Unit</Label>
                <Input value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
              <div>
                <Label className="text-xs">Planned Date</Label>
                <Input type="date" value={form.planned_date} onChange={e => setForm(f => ({ ...f, planned_date: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
              <div>
                <Label className="text-xs">Status</Label>
                <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v }))}>
                  <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>{['draft', 'scheduled', 'in_progress', 'completed', 'cancelled'].map(s => <SelectItem key={s} value={s} className="capitalize">{s.replace('_', ' ')}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Notes</Label>
              <Input value={form.notes || ''} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => saveMutation.mutate({ ...form, planned_quantity: parseFloat(form.planned_quantity) || 0 })} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
