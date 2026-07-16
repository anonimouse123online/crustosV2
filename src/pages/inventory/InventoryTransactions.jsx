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
import { Plus, Search } from 'lucide-react';
import ImportExport from '@/components/ImportExport';
import { useToast } from '@/components/ui/use-toast';
import { format } from 'date-fns';

const TXN_TYPES = ['sale', 'production_in', 'production_out', 'purchase_receipt', 'adjustment', 'transfer_in', 'transfer_out', 'waste', 'opening'];
const TXN_COLORS = { sale: 'bg-blue-50 text-blue-700', production_in: 'bg-emerald-50 text-emerald-700', production_out: 'bg-amber-50 text-amber-700', purchase_receipt: 'bg-purple-50 text-purple-700', adjustment: 'bg-gray-50 text-gray-700', waste: 'bg-red-50 text-red-700', opening: 'bg-primary/10 text-primary' };

const emptyForm = { item_type: 'ingredient', item_name: '', transaction_type: 'adjustment', quantity: '', unit: 'kg', notes: '', transaction_date: format(new Date(), 'yyyy-MM-dd') };

export default function InventoryTransactions() {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: transactions = [], isLoading } = useQuery({ queryKey: ['inv_transactions'], queryFn: () => base44.entities.InventoryTransaction.list('-created_date', 100) });

  const saveMutation = useMutation({
    mutationFn: (data) => base44.entities.InventoryTransaction.create(data),
    onSuccess: () => { qc.invalidateQueries(['inv_transactions']); setShowModal(false); toast({ title: 'Transaction recorded' }); },
  });

  const filtered = transactions.filter(t => (t.item_name || '').toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Inventory Transactions</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{transactions.length} transactions recorded</p>
        </div>
        <div className="flex items-center gap-2">
          <ImportExport entityName="InventoryTransaction" queryKey={['inv_transactions']} data={transactions} filename="inventory_transactions" columns={[
            { key: 'item_type' }, { key: 'item_id' }, { key: 'item_name' }, { key: 'transaction_type' },
            { key: 'quantity', type: 'number' }, { key: 'unit' }, { key: 'unit_cost', type: 'number' },
            { key: 'branch_id' }, { key: 'branch_name' }, { key: 'transaction_date' },
            { key: 'reference_id' }, { key: 'reference_type' }, { key: 'notes' },
          ]} transform={(r) => ({
            item_type: r.item_type || 'ingredient',
            item_id: r.item_id || r.item_name,
            item_name: r.item_name || '',
            transaction_type: r.transaction_type || 'adjustment',
            quantity: parseFloat(r.quantity) || 0,
            unit: r.unit || 'kg',
            unit_cost: r.unit_cost ? parseFloat(r.unit_cost) : undefined,
            branch_id: r.branch_id || undefined,
            branch_name: r.branch_name || undefined,
            transaction_date: r.transaction_date || undefined,
            reference_id: r.reference_id || undefined,
            reference_type: r.reference_type || undefined,
            notes: r.notes || undefined,
          })} />
          <Button size="sm" onClick={() => { setForm(emptyForm); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> Record Transaction
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search by item..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <Card className="border border-border">
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {['Date', 'Item', 'Type', 'Qty', 'Unit', 'Branch', 'Notes'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7}><div className="p-6 space-y-3">{Array(5).fill(0).map((_, i) => <div key={i} className="h-8 bg-muted animate-pulse rounded" />)}</div></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground text-sm">No transactions recorded</td></tr>
              ) : filtered.map(txn => (
                <tr key={txn.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-2.5 text-xs">{txn.transaction_date || '—'}</td>
                  <td className="px-4 py-2.5 font-medium text-sm">{txn.item_name}</td>
                  <td className="px-4 py-2.5"><Badge variant="outline" className={`text-[10px] ${TXN_COLORS[txn.transaction_type] || ''}`}>{txn.transaction_type?.replace(/_/g, ' ')}</Badge></td>
                  <td className="px-4 py-2.5 font-semibold">{txn.quantity}</td>
                  <td className="px-4 py-2.5 text-xs">{txn.unit}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{txn.branch_name || '—'}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{txn.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-sora">Record Inventory Transaction</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div>
              <Label className="text-xs">Item Type</Label>
              <Select value={form.item_type} onValueChange={v => setForm(f => ({ ...f, item_type: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="ingredient">Ingredient</SelectItem><SelectItem value="product">Product</SelectItem></SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Transaction Type</Label>
              <Select value={form.transaction_type} onValueChange={v => setForm(f => ({ ...f, transaction_type: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{TXN_TYPES.map(t => <SelectItem key={t} value={t} className="capitalize">{t.replace(/_/g, ' ')}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Item Name</Label>
              <Input value={form.item_name} onChange={e => setForm(f => ({ ...f, item_name: e.target.value }))} className="mt-1 h-8 text-sm" placeholder="Enter item name" />
            </div>
            <div>
              <Label className="text-xs">Quantity</Label>
              <Input type="number" value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Unit</Label>
              <Input value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Date</Label>
              <Input type="date" value={form.transaction_date} onChange={e => setForm(f => ({ ...f, transaction_date: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Notes</Label>
              <Input value={form.notes || ''} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => saveMutation.mutate({ ...form, quantity: parseFloat(form.quantity) || 0, item_id: form.item_name })} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}