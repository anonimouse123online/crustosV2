import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Save, Layers } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { format } from 'date-fns';

export default function InventoryBreakdown() {
  const [breakdownDate, setBreakdownDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [branchId, setBranchId] = useState('');
  const [rows, setRows] = useState({});
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.filter({ status: 'active' }) });
  const { data: products = [] } = useQuery({ queryKey: ['products'], queryFn: () => base44.entities.Product.filter({ status: 'active' }) });
  const { data: breakdowns = [] } = useQuery({ queryKey: ['inventory_breakdowns'], queryFn: () => base44.entities.InventoryBreakdown.list('-breakdown_date', 1000) });
  const { data: prodOrders = [] } = useQuery({ queryKey: ['production_orders'], queryFn: () => base44.entities.ProductionOrder.list('-created_date', 500) });

  useEffect(() => {
    if (!branchId && branches.length > 0) setBranchId(branches[0].id);
  }, [branches, branchId]);

  // Prior day balance per product (most recent breakdown before selected date, same branch)
  const priorBalances = useMemo(() => {
    const map = {};
    breakdowns
      .filter(b => b.breakdown_date < breakdownDate && (b.branch_id || '') === (branchId || ''))
      .sort((a, b) => (a.breakdown_date < b.breakdown_date ? 1 : -1))
      .forEach(b => { if (map[b.product_id] === undefined) map[b.product_id] = b.balance_qty || 0; });
    return map;
  }, [breakdowns, breakdownDate, branchId]);

  // Produced qty per product for selected date (in_progress + completed)
  const producedMap = useMemo(() => {
    const map = {};
    prodOrders
      .filter(o => o.planned_date === breakdownDate && (o.branch_id || '') === (branchId || ''))
      .forEach(o => {
        const qty = o.status === 'completed' ? (o.actual_quantity || 0) : (o.planned_quantity || 0);
        map[o.product_id] = (map[o.product_id] || 0) + qty;
      });
    return map;
  }, [prodOrders, breakdownDate, branchId]);

  // Today's saved breakdowns
  const todayRows = useMemo(() => {
    const map = {};
    breakdowns.filter(b => b.breakdown_date === breakdownDate && (b.branch_id || '') === (branchId || '')).forEach(b => { map[b.product_id] = b; });
    return map;
  }, [breakdowns, breakdownDate, branchId]);

  // Initialize row inputs from computed/saved values
  useEffect(() => {
    const init = {};
    products.forEach(p => {
      const saved = todayRows[p.id];
      init[p.id] = {
        beg: saved ? (saved.beg_qty ?? 0) : (priorBalances[p.id] || 0),
        produced: saved ? (saved.produced_qty ?? 0) : (producedMap[p.id] || 0),
        pull_out: saved ? (saved.pull_out_qty ?? 0) : 0,
        balance: saved ? (saved.balance_qty ?? 0) : 0,
        price: saved ? (saved.unit_price ?? 0) : (p.selling_price || 0),
      };
    });
    setRows(init);
  }, [products, todayRows, priorBalances, producedMap]);

  const setField = (pid, field, val) => setRows(r => ({ ...r, [pid]: { ...r[pid], [field]: val } }));

  const totalQty = (r) => (parseFloat(r.beg) || 0) + (parseFloat(r.produced) || 0) + (parseFloat(r.pull_out) || 0) + (parseFloat(r.balance) || 0);
  const totalAmount = (r) => totalQty(r) * (parseFloat(r.price) || 0);

  const grandTotalQty = products.reduce((s, p) => s + (rows[p.id] ? totalQty(rows[p.id]) : 0), 0);
  const grandTotalAmount = products.reduce((s, p) => s + (rows[p.id] ? totalAmount(rows[p.id]) : 0), 0);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const existing = Object.values(todayRows);
      if (existing.length > 0) {
        await base44.entities.InventoryBreakdown.deleteMany({ breakdown_date: breakdownDate, branch_id: branchId || '' });
      }
      const payload = products.map(p => {
        const r = rows[p.id] || {};
        return {
          breakdown_date: breakdownDate,
          branch_id: branchId || '',
          branch_name: branches.find(b => b.id === branchId)?.name || '',
          product_id: p.id,
          product_name: p.name,
          beg_qty: parseFloat(r.beg) || 0,
          produced_qty: parseFloat(r.produced) || 0,
          pull_out_qty: parseFloat(r.pull_out) || 0,
          balance_qty: parseFloat(r.balance) || 0,
          unit_price: parseFloat(r.price) || 0,
          total_qty: totalQty(r),
          total_amount: totalAmount(r),
        };
      }).filter(r => r.total_qty > 0 || r.balance_qty > 0);
      if (payload.length === 0) throw new Error('No quantities entered');
      return base44.entities.InventoryBreakdown.bulkCreate(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries(['inventory_breakdowns']);
      toast({ title: 'Inventory breakdown saved' });
    },
    onError: (err) => toast({ title: 'Save failed', description: err.message, variant: 'destructive' }),
  });

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Inventory Breakdown</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Daily per-product movement: beginning, produced, pull-out, balance & value</p>
        </div>
      </div>

      <Card className="border border-border">
        <CardContent className="p-4">
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div>
              <Label className="text-xs">Date</Label>
              <Input type="date" value={breakdownDate} onChange={e => setBreakdownDate(e.target.value)} className="mt-1 h-9 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Branch</Label>
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger className="mt-1 h-9 text-sm"><SelectValue placeholder="Select branch" /></SelectTrigger>
                <SelectContent>{branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button className="w-full" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                <Save className="w-4 h-4 mr-1.5" /> {saveMutation.isPending ? 'Saving...' : 'Save Breakdown'}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left px-3 py-2.5 text-xs font-semibold uppercase tracking-wider sticky left-0 bg-muted/50">Product</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Beg (today)</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Produced / In Prod</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Pull Out</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Balance</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Price</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Total Qty</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Total Amount</th>
                </tr>
              </thead>
              <tbody>
                {products.map(p => {
                  const r = rows[p.id] || { beg: 0, produced: 0, pull_out: 0, balance: 0, price: 0 };
                  const tq = totalQty(r);
                  const ta = totalAmount(r);
                  return (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium sticky left-0 bg-card">{p.name}</td>
                      <td className="px-3 py-2"><Input type="number" value={r.beg} onChange={e => setField(p.id, 'beg', e.target.value)} className="h-8 w-24 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2"><Input type="number" value={r.produced} onChange={e => setField(p.id, 'produced', e.target.value)} className="h-8 w-24 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2"><Input type="number" value={r.pull_out} onChange={e => setField(p.id, 'pull_out', e.target.value)} className="h-8 w-24 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2"><Input type="number" value={r.balance} onChange={e => setField(p.id, 'balance', e.target.value)} className="h-8 w-24 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2"><Input type="number" value={r.price} onChange={e => setField(p.id, 'price', e.target.value)} className="h-8 w-24 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2 text-right font-semibold">{tq.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-primary">₱{ta.toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 bg-muted/40 font-bold">
                  <td className="px-3 py-2.5 sticky left-0 bg-muted/40">TOTAL</td>
                  <td colSpan={5}></td>
                  <td className="px-3 py-2.5 text-right">{grandTotalQty.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-right text-primary">₱{grandTotalAmount.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" /> Total Qty = Beg + Produced + Pull Out + Balance · Total Amount = Total Qty × Price · Prior day's Balance auto-fills today's Beg.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}