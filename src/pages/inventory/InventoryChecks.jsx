import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Save, ClipboardList, ArrowRight } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { format, parseISO, subDays } from 'date-fns';

export default function InventoryChecks() {
  const [checkDate, setCheckDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [branchId, setBranchId] = useState('all');
  const [endings, setEndings] = useState({});
  const [beginnings, setBeginnings] = useState({});
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.filter({ status: 'active' }) });
  const { data: ingredients = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => base44.entities.Ingredient.filter({ status: 'active' }) });
  const { data: checks = [], isLoading } = useQuery({ queryKey: ['inventory_checks'], queryFn: () => base44.entities.InventoryCheck.list('-check_date', 500) });

  // Build prior-day ending lookup: most recent ending_qty per item before checkDate
  const priorEndings = useMemo(() => {
    const map = {};
    checks
      .filter(c => c.check_date < checkDate)
      .sort((a, b) => (a.check_date < b.check_date ? 1 : -1))
      .forEach(c => {
        const key = `${c.item_id}`;
        if (map[key] === undefined) map[key] = c.ending_qty ?? 0;
      });
    return map;
  }, [checks, checkDate]);

  // Today's checks already recorded (so we don't duplicate)
  const todayRecorded = useMemo(() => {
    const set = new Set();
    checks.filter(c => c.check_date === checkDate).forEach(c => set.add(c.item_id));
    return set;
  }, [checks, checkDate]);

  const filteredIngredients = ingredients.filter(i => branchId === 'all' || true);

  const getBeginning = (ing) => (beginnings[ing.id] !== undefined && beginnings[ing.id] !== '' ? parseFloat(beginnings[ing.id]) : (priorEndings[ing.id] !== undefined ? priorEndings[ing.id] : (ing.current_stock || 0)));

  const saveMutation = useMutation({
    mutationFn: async () => {
      const rows = filteredIngredients
        .filter(i => endings[i.id] !== undefined && endings[i.id] !== '' && !todayRecorded.has(i.id))
        .map(i => {
          const beg = parseFloat(getBeginning(i)) || 0;
          const end = parseFloat(endings[i.id]) || 0;
          return {
            check_date: checkDate,
            branch_id: branchId === 'all' ? '' : branchId,
            branch_name: branches.find(b => b.id === branchId)?.name || '',
            item_type: 'ingredient',
            item_id: i.id,
            item_name: i.name,
            unit: i.unit,
            beginning_qty: beg,
            ending_qty: end,
            variance: end - beg,
            recorded_by: 'Admin',
          };
        });
      if (rows.length === 0) throw new Error('No ending quantities entered');
      return base44.entities.InventoryCheck.bulkCreate(rows);
    },
    onSuccess: () => {
      qc.invalidateQueries(['inventory_checks']);
      setEndings({});
      toast({ title: 'Daily inventory check saved', description: `${Object.keys(endings).length} items recorded` });
    },
    onError: (err) => toast({ title: 'Save failed', description: err.message, variant: 'destructive' }),
  });

  const todaysChecks = checks.filter(c => c.check_date === checkDate).sort((a, b) => a.item_name.localeCompare(b.item_name));
  const historyChecks = checks.filter(c => c.check_date !== checkDate).slice(0, 30);

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Daily Inventory Check</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Record beginning & ending stock; prior day's ending auto-carries forward</p>
        </div>
      </div>

      <Card className="border border-border">
        <CardContent className="p-4">
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div>
              <Label className="text-xs">Check Date</Label>
              <Input type="date" value={checkDate} onChange={e => setCheckDate(e.target.value)} className="mt-1 h-9 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Branch</Label>
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger className="mt-1 h-9 text-sm"><SelectValue placeholder="All branches" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All branches</SelectItem>
                  {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button className="w-full" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                <Save className="w-4 h-4 mr-1.5" /> {saveMutation.isPending ? 'Saving...' : 'Save Daily Check'}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Ingredient</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Unit</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Beginning</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold uppercase tracking-wider"></th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Ending</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Variance</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr><td colSpan={7} className="p-6 space-y-2">{Array(6).fill(0).map((_, i) => <div key={i} className="h-8 bg-muted animate-pulse rounded" />)}</td></tr>
                ) : filteredIngredients.map(ing => {
                  const beg = getBeginning(ing);
                  const end = endings[ing.id] !== undefined && endings[ing.id] !== '' ? parseFloat(endings[ing.id]) || 0 : null;
                  const recorded = todayRecorded.has(ing.id);
                  const variance = end !== null ? end - beg : null;
                  return (
                    <tr key={ing.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-2.5 font-medium">{ing.name}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{ing.unit}</td>
                      <td className="px-4 py-2.5 text-right">
                        {recorded ? (
                          <span className="text-sm font-medium">{(todaysChecks.find(c => c.item_id === ing.id)?.beginning_qty || 0).toFixed(2)}</span>
                        ) : (
                          <Input type="number" placeholder={beg.toFixed(2)} value={beginnings[ing.id] ?? ''} onChange={e => setBeginnings(s => ({ ...s, [ing.id]: e.target.value }))} className="h-8 w-28 text-sm text-right ml-auto" />
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center text-muted-foreground"><ArrowRight className="w-3.5 h-3.5 inline" /></td>
                      <td className="px-4 py-2.5 text-right">
                        {recorded ? (
                          <span className="text-sm font-medium">{todaysChecks.find(c => c.item_id === ing.id)?.ending_qty?.toFixed(2)}</span>
                        ) : (
                          <Input type="number" placeholder="0.00" value={endings[ing.id] ?? ''} onChange={e => setEndings(s => ({ ...s, [ing.id]: e.target.value }))} className="h-8 w-28 text-sm text-right ml-auto" />
                        )}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-medium ${variance === null ? '' : variance === 0 ? 'text-muted-foreground' : variance > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {variance === null ? '—' : (variance > 0 ? '+' : '') + variance.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {recorded ? <Badge className="text-[10px] bg-emerald-100 text-emerald-700 border-emerald-200">Recorded</Badge> : <Badge variant="outline" className="text-[10px]">Pending</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {todaysChecks.length > 0 && (
        <Card className="border border-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <ClipboardList className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-sora font-semibold">Recorded on {format(parseISO(checkDate), 'MMM d, yyyy')}</h2>
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left px-4 py-2 text-xs font-semibold uppercase">Ingredient</th>
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Beginning</th>
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Ending</th>
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {todaysChecks.map(c => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="px-4 py-2 font-medium">{c.item_name}</td>
                      <td className="px-4 py-2 text-right">{(c.beginning_qty || 0).toFixed(2)}</td>
                      <td className="px-4 py-2 text-right">{(c.ending_qty || 0).toFixed(2)}</td>
                      <td className={`px-4 py-2 text-right font-medium ${(c.variance || 0) === 0 ? 'text-muted-foreground' : (c.variance || 0) > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {(c.variance || 0) > 0 ? '+' : ''}{(c.variance || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {historyChecks.length > 0 && (
        <Card className="border border-border">
          <CardContent className="p-4">
            <h2 className="text-sm font-sora font-semibold mb-3">Recent History</h2>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left px-4 py-2 text-xs font-semibold uppercase">Date</th>
                    <th className="text-left px-4 py-2 text-xs font-semibold uppercase">Ingredient</th>
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Beginning</th>
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Ending</th>
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {historyChecks.map(c => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="px-4 py-2 text-xs">{c.check_date}</td>
                      <td className="px-4 py-2 font-medium">{c.item_name}</td>
                      <td className="px-4 py-2 text-right">{(c.beginning_qty || 0).toFixed(2)}</td>
                      <td className="px-4 py-2 text-right">{(c.ending_qty || 0).toFixed(2)}</td>
                      <td className={`px-4 py-2 text-right font-medium ${(c.variance || 0) === 0 ? 'text-muted-foreground' : (c.variance || 0) > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {(c.variance || 0) > 0 ? '+' : ''}{(c.variance || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}