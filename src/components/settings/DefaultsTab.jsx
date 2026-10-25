import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Save } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useSettings } from '@/hooks/useSettings';

export default function DefaultsTab() {
  const { settings, isLoading, save, isSaving } = useSettings();
  const [form, setForm] = useState(null);
  const { toast } = useToast();

  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: () => base44.entities.Branch.filter({ status: 'active' }),
  });

  useEffect(() => {
    if (settings && form === null) setForm({ ...settings });
  }, [settings, form]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    const branch = branches.find(b => b.id === form.default_branch_id);
    try {
      await save({
        ...form,
        default_branch_name: branch ? branch.name : '',
        low_stock_threshold: parseFloat(form.low_stock_threshold) || 0,
        default_reorder_point: parseFloat(form.default_reorder_point) || 0,
        default_safety_stock: parseFloat(form.default_safety_stock) || 0,
      });
      toast({ title: 'Defaults saved' });
    } catch (e) {
      toast({ title: 'Could not save defaults', variant: 'destructive' });
    }
  };

  if (isLoading || !form) {
    return <Card className="border border-border"><CardContent className="p-6 text-sm text-muted-foreground">Loading settings...</CardContent></Card>;
  }

  return (
    <Card className="border border-border">
      <CardHeader className="pb-3">
        <CardTitle className="font-sora text-base">Branch &amp; Stock Defaults</CardTitle>
        <CardDescription>Defaults applied when creating new products, ingredients and production orders</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Default Branch</Label>
            <Select value={form.default_branch_id || 'none'} onValueChange={v => set('default_branch_id', v === 'none' ? '' : v)}>
              <SelectTrigger className="mt-1 h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Low Stock Threshold</Label>
            <Input type="number" value={form.low_stock_threshold} onChange={e => set('low_stock_threshold', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Default Reorder Point</Label>
            <Input type="number" value={form.default_reorder_point} onChange={e => set('default_reorder_point', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Default Safety Stock</Label>
            <Input type="number" value={form.default_safety_stock} onChange={e => set('default_safety_stock', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
          <div>
            <p className="text-sm font-medium">Low Stock Alerts</p>
            <p className="text-xs text-muted-foreground">Highlight items that fall below the low stock threshold</p>
          </div>
          <Switch checked={!!form.low_stock_alerts} onCheckedChange={v => set('low_stock_alerts', v)} />
        </div>

        <div className="flex justify-end">
          <Button size="sm" onClick={handleSave} disabled={isSaving}>
            <Save className="w-4 h-4 mr-1.5" /> {isSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}