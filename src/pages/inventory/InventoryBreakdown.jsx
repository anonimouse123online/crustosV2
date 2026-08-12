import { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Save, Layers, Download, Upload, FileSpreadsheet } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { exportToCsv, downloadTemplate, parseCsvFile } from '@/lib/csvUtils';
import { format } from 'date-fns';

const SHIFT_ORDER = { AM: 0, PM: 1 };
const EXPORT_COLUMNS = [
  { key: 'breakdown_date', label: 'breakdown_date' },
  { key: 'branch_id', label: 'branch_id' },
  { key: 'branch_name', label: 'branch_name' },
  { key: 'shift', label: 'shift' },
  { key: 'product_id', label: 'product_id' },
  { key: 'product_name', label: 'product_name' },
  { key: 'kg', label: 'kg' },
  { key: 'beg_qty', label: 'beg_qty' },
  { key: 'produced_qty', label: 'produced_qty' },
  { key: 'pull_out_qty', label: 'pull_out_qty' },
  { key: 'balance_qty', label: 'balance_qty' },
  { key: 'unit_price', label: 'unit_price' },
  { key: 'total_qty', label: 'total_qty' },
  { key: 'total_amount', label: 'total_amount' },
];
const EXPORT_KEYS = EXPORT_COLUMNS.map(c => c.key);

const coerceRow = (r) => {
  const beg = parseFloat(r.beg_qty) || 0;
  const produced = parseFloat(r.produced_qty) || 0;
  const pullOut = parseFloat(r.pull_out_qty) || 0;
  const price = parseFloat(r.unit_price) || 0;
  const totalQty = beg + produced - pullOut;
  return {
    breakdown_date: r.breakdown_date || '',
    branch_id: r.branch_id || '',
    branch_name: r.branch_name || '',
    shift: (r.shift || 'AM').toUpperCase() === 'PM' ? 'PM' : 'AM',
    product_id: r.product_id || '',
    product_name: r.product_name || '',
    kg: parseInt(r.kg) || 0,
    beg_qty: beg,
    produced_qty: produced,
    pull_out_qty: pullOut,
    balance_qty: totalQty,
    unit_price: price,
    total_qty: totalQty,
    total_amount: +(totalQty * price).toFixed(2),
  };
};

const rowKey = (r) => `${r.breakdown_date}|${r.branch_id || ''}|${r.shift || 'AM'}|${r.product_id}`;
const cleanName = (name) => (name || '').replace(/\s*\([^)]*\)/g, '').replace(/\s*\d+(\.\d+)?\s*(kg|g|lbs|lb|oz)\b/gi, '').replace(/\s+/g, ' ').trim();
const TRACKED = ['kg', 'beg_qty', 'produced_qty', 'pull_out_qty', 'balance_qty', 'unit_price', 'total_qty', 'total_amount'];

export default function InventoryBreakdown() {
  const [breakdownDate, setBreakdownDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [branchId, setBranchId] = useState('');
  const [shift, setShift] = useState('AM');
  const [rows, setRows] = useState({});
  const [pendingProduced, setPendingProduced] = useState(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.filter({ status: 'active' }) });
  const { data: products = [] } = useQuery({ queryKey: ['products', 'active'], queryFn: () => base44.entities.Product.filter({ status: 'active' }) });
  const { data: breakdowns = [] } = useQuery({ queryKey: ['inventory_breakdowns'], queryFn: () => base44.entities.InventoryBreakdown.list('-breakdown_date', 1000) });

  useEffect(() => {
    if (!branchId && branches.length > 0) setBranchId(branches[0].id);
  }, [branches, branchId]);

  // Prior balance per product: most recent breakdown before (date, shift) for same branch
  const priorBalances = useMemo(() => {
    const map = {};
    breakdowns
      .filter(b => (b.branch_id || '') === (branchId || ''))
      .filter(b => {
        if (b.breakdown_date < breakdownDate) return true;
        if (b.breakdown_date === breakdownDate && (SHIFT_ORDER[b.shift] ?? 0) < (SHIFT_ORDER[shift] ?? 0)) return true;
        return false;
      })
      .sort((a, b) => a.breakdown_date < b.breakdown_date ? 1 : a.breakdown_date > b.breakdown_date ? -1 : ((SHIFT_ORDER[b.shift] ?? 0) - (SHIFT_ORDER[a.shift] ?? 0)))
      .forEach(b => { if (map[b.product_id] === undefined) map[b.product_id] = b.balance_qty || 0; });
    return map;
  }, [breakdowns, breakdownDate, branchId, shift]);

  // Today's saved breakdowns for this date+branch+shift
  const todayRows = useMemo(() => {
    const map = {};
    breakdowns
      .filter(b => b.breakdown_date === breakdownDate && (b.branch_id || '') === (branchId || '') && (b.shift || 'AM') === shift)
      .forEach(b => { map[b.product_id] = b; });
    return map;
  }, [breakdowns, breakdownDate, branchId, shift]);

  // Initialize row inputs from computed/saved values
  useEffect(() => {
    const init = {};
    products.forEach(p => {
      const saved = todayRows[p.id];
      init[p.id] = {
        kg: saved ? (saved.kg ?? 0) : 0,
        beg: saved ? (saved.beg_qty ?? 0) : (priorBalances[p.id] || 0),
        produced: saved ? (saved.produced_qty ?? 0) : 0,
        pull_out: saved ? (saved.pull_out_qty ?? 0) : 0,
        price: saved ? (saved.unit_price ?? 0) : (p.selling_price || 0),
      };
    });
    setRows(init);
  }, [products, todayRows, priorBalances]);

  const setField = (pid, field, val) => setRows(r => ({ ...r, [pid]: { ...r[pid], [field]: val } }));
  const setKg = (pid, val) => setRows(r => ({ ...r, [pid]: { ...r[pid], kg: val, produced: val } }));

  const totalQty = (r) => (parseFloat(r.beg) || 0) + (parseFloat(r.produced) || 0) - (parseFloat(r.pull_out) || 0);
  const totalAmount = (r) => totalQty(r) * (parseFloat(r.price) || 0);

  const grandTotalQty = products.reduce((s, p) => s + (rows[p.id] ? totalQty(rows[p.id]) : 0), 0);
  const grandTotalAmount = products.reduce((s, p) => s + (rows[p.id] ? totalAmount(rows[p.id]) : 0), 0);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const existing = Object.values(todayRows);
      if (existing.length > 0) {
        await base44.entities.InventoryBreakdown.deleteMany({ breakdown_date: breakdownDate, branch_id: branchId || '', shift });
      }
      const payload = products.map(p => {
        const r = rows[p.id] || {};
        return {
          breakdown_date: breakdownDate,
          branch_id: branchId || '',
          branch_name: branches.find(b => b.id === branchId)?.name || '',
          shift,
          product_id: p.id,
          product_name: p.name,
          kg: parseInt(r.kg) || 0,
          beg_qty: parseFloat(r.beg) || 0,
          produced_qty: parseFloat(r.produced) || 0,
          pull_out_qty: parseFloat(r.pull_out) || 0,
          balance_qty: totalQty(r),
          unit_price: parseFloat(r.price) || 0,
          total_qty: totalQty(r),
          total_amount: totalAmount(r),
        };
      }).filter(r => r.total_qty > 0 || r.kg > 0);
      if (payload.length === 0) throw new Error('No quantities entered');
      return base44.entities.InventoryBreakdown.bulkCreate(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries(['inventory_breakdowns']);
      toast({ title: 'Inventory breakdown saved' });
    },
    onError: (err) => toast({ title: 'Save failed', description: err.message, variant: 'destructive' }),
  });

  const handleExport = () => {
    const rowsToExport = (breakdowns || []).map(b => ({
      breakdown_date: b.breakdown_date,
      branch_id: b.branch_id || '',
      branch_name: b.branch_name || '',
      shift: b.shift || 'AM',
      product_id: b.product_id,
      product_name: b.product_name || '',
      kg: b.kg ?? 0,
      beg_qty: b.beg_qty ?? 0,
      produced_qty: b.produced_qty ?? 0,
      pull_out_qty: b.pull_out_qty ?? 0,
      balance_qty: b.balance_qty ?? 0,
      unit_price: b.unit_price ?? 0,
      total_qty: b.total_qty ?? 0,
      total_amount: b.total_amount ?? 0,
    }));
    exportToCsv('inventory_breakdowns', rowsToExport, EXPORT_KEYS);
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const parsed = await parseCsvFile(file);
      const records = parsed.map(coerceRow).filter(r => r.product_id && r.breakdown_date);
      if (records.length === 0) {
        toast({ title: 'No valid rows to import', variant: 'destructive' });
        setImporting(false);
        e.target.value = '';
        return;
      }
      const existingMap = {};
      (breakdowns || []).forEach(b => { existingMap[rowKey(b)] = b; });
      const toCreate = [];
      const toUpdate = [];
      let skipped = 0;
      records.forEach(rec => {
        const ex = existingMap[rowKey(rec)];
        if (!ex) {
          toCreate.push(rec);
        } else {
          const changed = TRACKED.some(f => (ex[f] ?? 0) !== (rec[f] ?? 0));
          if (changed) toUpdate.push({ id: ex.id, ...rec });
          else skipped++;
        }
      });
      if (toCreate.length > 0) await base44.entities.InventoryBreakdown.bulkCreate(toCreate);
      if (toUpdate.length > 0) await base44.entities.InventoryBreakdown.bulkUpdate(toUpdate);
      qc.invalidateQueries(['inventory_breakdowns']);
      toast({
        title: 'Import complete',
        description: `${toCreate.length} created · ${toUpdate.length} updated · ${skipped} duplicates skipped`,
      });
    } catch (err) {
      toast({ title: 'Import failed', description: err.message, variant: 'destructive' });
    }
    setImporting(false);
    e.target.value = '';
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Inventory Breakdown</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Daily per-product movement: beginning, produced, pull-out, balance & value</p>
        </div>
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImport} />
          <Button variant="outline" size="sm" onClick={handleExport} disabled={!breakdowns || breakdowns.length === 0}>
            <Download className="w-4 h-4 mr-1.5" /> Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={importing}>
            <Upload className="w-4 h-4 mr-1.5" /> {importing ? 'Importing...' : 'Import CSV'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => downloadTemplate('inventory_breakdowns_template', EXPORT_KEYS)} title="Download CSV template">
            <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Template
          </Button>
        </div>
      </div>

      <Card className="border border-border">
        <CardContent className="p-4">
          <div className="grid grid-cols-4 gap-3 mb-4">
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
            <div>
              <Label className="text-xs">Shift</Label>
              <Select value={shift} onValueChange={setShift}>
                <SelectTrigger className="mt-1 h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="AM">AM</SelectItem>
                  <SelectItem value="PM">PM</SelectItem>
                </SelectContent>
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
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Kg</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Produced / In Prod</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Beg (today)</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Pull Out</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Price</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Total Qty (Ending)</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold uppercase tracking-wider">Total Amount</th>
                </tr>
              </thead>
              <tbody>
                {products.map(p => {
                  const r = rows[p.id] || { kg: 0, beg: 0, produced: 0, pull_out: 0, price: 0 };
                  const tq = totalQty(r);
                  const ta = totalAmount(r);
                  return (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium sticky left-0 bg-card">{cleanName(p.name)}</td>
                      <td className="px-3 py-2"><Input type="number" step="1" min="0" value={r.kg} onChange={e => setKg(p.id, e.target.value)} className="h-8 w-20 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2"><Input type="number" value={r.produced} onChange={e => setField(p.id, 'produced', e.target.value)} onBlur={e => { const v = parseFloat(e.target.value) || 0; if (v !== (parseFloat(r.kg) || 0)) setPendingProduced({ pid: p.id, val: v }); }} className="h-8 w-24 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2"><Input type="number" value={r.beg} onChange={e => setField(p.id, 'beg', e.target.value)} className="h-8 w-24 text-sm text-right ml-auto" /></td>
                      <td className="px-3 py-2"><Input type="number" value={r.pull_out} onChange={e => setField(p.id, 'pull_out', e.target.value)} className="h-8 w-24 text-sm text-right ml-auto" /></td>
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
            <Layers className="w-3.5 h-3.5" /> Produced / In Prod auto-calculates from Kg (overridable with confirmation) · Total Qty (Ending) = Beg + Produced − Pull Out · Total Amount = Total Qty × Price · Prior shift/day Balance auto-fills Beg · Import skips exact duplicates and overwrites changed rows.
          </p>
        </CardContent>
      </Card>

      <AlertDialog open={!!pendingProduced} onOpenChange={(open) => { if (!open) setPendingProduced(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Override Produced / In Prod value?</AlertDialogTitle>
            <AlertDialogDescription>
              Produced / In Prod is auto-calculated from the Kg input. Keep the overridden value of <span className="font-semibold text-foreground">{pendingProduced?.val}</span>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => pendingProduced && setField(pendingProduced.pid, 'produced', String(parseFloat(rows[pendingProduced.pid]?.kg) || 0))}>Revert to auto (Kg)</AlertDialogCancel>
            <AlertDialogAction>Keep override</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}