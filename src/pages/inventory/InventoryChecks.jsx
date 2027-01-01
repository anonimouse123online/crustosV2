import { useState, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Save, ClipboardList, ArrowRight } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { format, parseISO } from 'date-fns';
import { useAuth } from '@/lib/AuthContext';
import { assignedBranchId, inventoryLoadErrorMessage } from '@/lib/branch-inventory';

export default function InventoryChecks() {
  const [checkDate, setCheckDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const { user } = useAuth();
  const branchId = assignedBranchId(user);
  const [endings, setEndings] = useState({});
  const [beginnings, setBeginnings] = useState({});
  const { toast } = useToast();
  const qc = useQueryClient();
  const submissionKey = useRef(null);

  const { data: branchInventory, isLoading: inventoryLoading, isError: inventoryError, error: inventoryFailure, refetch: retryInventory } = useQuery({ queryKey: ['branch-inventory', branchId], queryFn: () => api.inventory.branch(branchId), enabled: Boolean(branchId), retry: false });
  const ingredients = Array.isArray(branchInventory?.items) ? branchInventory.items : [];
  const { data: checks = [], isLoading, isError: checksError, error: checksFailure, refetch: retryChecks } = useQuery({ queryKey: ['inventory_checks'], queryFn: () => api.entities.InventoryCheck.list('-check_date', 500), select: rows => Array.isArray(rows) ? rows : [] });

  // Build prior-day ending lookup: most recent ending_qty per item before checkDate
  const priorEndings = useMemo(() => {
    const map = {};
    checks
      .filter(c => c.check_date < checkDate)
      .sort((a, b) => (a.check_date < b.check_date ? 1 : -1))
      .forEach(c => {
        if (c.branch_id !== branchId) return;
        const key = c.item_id;
        if (map[key] === undefined) map[key] = c.ending_qty ?? 0;
      });
    return map;
  }, [checks, checkDate, branchId]);

  // Today's checks already recorded (so we don't duplicate)
  const todayRecorded = useMemo(() => {
    const set = new Set();
    checks.filter(c => c.check_date === checkDate && c.branch_id === branchId).forEach(c => set.add(c.item_id));
    return set;
  }, [checks, checkDate, branchId]);

  const filteredIngredients = ingredients;

  const getBeginning = ing => beginnings[ing.id] !== undefined && beginnings[ing.id] !== ''
    ? Number(beginnings[ing.id])
    : priorEndings[ing.id] !== undefined
      ? priorEndings[ing.id]
      : checkDate === format(new Date(), 'yyyy-MM-dd') && ing.current_stock != null
        ? ing.current_stock
        : null;

  const saveMutation = useMutation({
    mutationFn: async () => {
      const rows = filteredIngredients
        .filter(i => endings[i.id] !== undefined && endings[i.id] !== '' && getBeginning(i) != null && !todayRecorded.has(i.id))
        .map(i => {
          const beg = Number(getBeginning(i));
          const end = Number(endings[i.id]);
          return {
            check_date: checkDate,
            branch_id: branchId,
            idempotency_key: submissionKey.current || (submissionKey.current = crypto.randomUUID()),
            item_type: 'ingredient',
            item_id: i.id,
            item_name_snapshot: i.name,
            unit: i.unit,
            beginning_qty: beg,
            ending_qty: end,
          };
        });
      if (rows.length === 0) throw new Error('No ending quantities entered');
      return api.entities.InventoryCheck.bulkCreate(rows);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory_checks'] });
      setEndings({});
      submissionKey.current = null;
      toast({ title: 'Daily inventory check saved', description: `${Object.keys(endings).length} items recorded` });
    },
    onError: (err) => toast({ title: 'Save failed', description: err.message, variant: 'destructive' }),
  });

  const todaysChecks = checks.filter(c => c.check_date === checkDate && c.branch_id === branchId).sort((a, b) => String(a.item_name || '').localeCompare(String(b.item_name || '')));
  const historyChecks = checks.filter(c => c.check_date !== checkDate && c.branch_id === branchId).slice(0, 30);

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Daily Inventory Check</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Record beginning and ending stock; the prior day's ending count can carry forward.</p>
          <p className="mt-1 text-xs text-muted-foreground">Physical stock change is ending quantity minus beginning quantity. It is not an unexplained-loss calculation because all inventory movements are not yet integrated.</p>
        </div>
      </div>

      {!branchId && <Card><CardContent className="p-4 text-sm">This account has no valid operational bakery assignment.</CardContent></Card>}
      {inventoryLoading && <p className="text-sm text-muted-foreground">Loading branch inventory...</p>}
      {inventoryError && <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"><span className="text-destructive">{inventoryLoadErrorMessage(inventoryFailure)}</span><Button variant="outline" size="sm" onClick={() => retryInventory()}>Retry</Button></CardContent></Card>}
      {checksError && <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"><span className="text-destructive">{checksFailure instanceof ApiError && checksFailure.status === 401 ? 'Your session has expired. Sign in again to load daily checks.' : checksFailure instanceof ApiError && checksFailure.status === 403 ? 'You do not have permission to view these daily checks.' : checksFailure instanceof ApiError && checksFailure.status === 404 ? 'Daily check records could not be found.' : 'Unable to load daily check records. Please retry.'}</span><Button variant="outline" size="sm" onClick={() => retryChecks()}>Retry</Button></CardContent></Card>}

      <Card className="border border-border">
        <CardContent className="p-4">
            <div className="grid grid-cols-3 gap-3 mb-4 max-[639px]:grid-cols-1">
            <div>
              <Label className="text-xs">Check Date</Label>
              <Input type="date" value={checkDate} onChange={e => setCheckDate(e.target.value)} className="mt-1 h-9 text-sm" />
            </div>
            <div><Label className="text-xs">Bakery</Label><p className="mt-2 text-sm">{user?.operational_branch_name || 'Unassigned'}</p></div>
            <div className="flex items-end">
              <Button className="w-full" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !branchId || !branchInventory?.setup_complete}>
                <Save className="w-4 h-4 mr-1.5" /> {saveMutation.isPending ? 'Saving...' : 'Save Daily Check'}
              </Button>
            </div>
          </div>

          {branchInventory && !branchInventory.setup_complete && <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Verify opening stock in Ingredients before recording daily checks. Missing branch balances are not treated as zero.</p>}

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Ingredient</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Unit</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Beginning</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold uppercase tracking-wider"></th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Ending</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Physical stock change</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading || inventoryLoading ? (
                  <tr><td colSpan={7} className="p-6 space-y-2">{Array(6).fill(0).map((_, i) => <div key={i} className="h-8 bg-muted animate-pulse rounded" />)}</td></tr>
                ) : filteredIngredients.length ? filteredIngredients.map(ing => {
                  const beg = getBeginning(ing);
                  const end = endings[ing.id] !== undefined && endings[ing.id] !== '' ? Number(endings[ing.id]) : null;
                  const recorded = todayRecorded.has(ing.id);
                  const variance = end !== null && beg !== null ? end - beg : null;
                  return (
                    <tr key={ing.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-2.5 font-medium">{ing.name}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{ing.unit}</td>
                      <td className="px-4 py-2.5 text-right">
                        {recorded ? (
                          <span className="text-sm font-medium">{(todaysChecks.find(c => c.item_id === ing.id)?.beginning_qty || 0).toFixed(2)}</span>
                        ) : (
                          <Input type="number" min="0" step="0.0001" placeholder={beg === null ? 'Unverified' : beg.toFixed(2)} value={beginnings[ing.id] ?? ''} onChange={e => setBeginnings(s => ({ ...s, [ing.id]: e.target.value }))} className="h-8 w-28 text-sm text-right ml-auto" />
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center text-muted-foreground"><ArrowRight className="w-3.5 h-3.5 inline" /></td>
                      <td className="px-4 py-2.5 text-right">
                        {recorded ? (
                          <span className="text-sm font-medium">{todaysChecks.find(c => c.item_id === ing.id)?.ending_qty?.toFixed(2)}</span>
                        ) : (
                          <Input type="number" min="0" step="0.0001" placeholder="0.00" value={endings[ing.id] ?? ''} onChange={e => setEndings(s => ({ ...s, [ing.id]: e.target.value }))} className="h-8 w-28 text-sm text-right ml-auto" />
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
                }) : <tr><td colSpan={7} className="p-6 text-center text-sm text-muted-foreground">{branchInventory?.setup_complete === false ? 'No verified opening balances are available. Verify opening stock in Ingredients before recording daily checks.' : 'No active ingredients are configured for this branch.'}</td></tr>}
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
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Physical stock change</th>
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
                    <th className="text-right px-4 py-2 text-xs font-semibold uppercase">Physical stock change</th>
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
