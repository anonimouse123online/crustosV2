import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Save } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useSettings } from '@/hooks/useSettings';

export default function CompanyTab() {
  const { settings, isLoading, save, isSaving } = useSettings();
  const [form, setForm] = useState(null);
  const { toast } = useToast();

  useEffect(() => {
    if (settings && form === null) setForm({ ...settings });
  }, [settings, form]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    try {
      await save({ ...form, tax_rate: parseFloat(form.tax_rate) || 0 });
      toast({ title: 'Company settings saved' });
    } catch (e) {
      toast({ title: 'Could not save settings', variant: 'destructive' });
    }
  };

  if (isLoading || !form) {
    return <Card className="border border-border"><CardContent className="p-6 text-sm text-muted-foreground">Loading settings...</CardContent></Card>;
  }

  return (
    <Card className="border border-border">
      <CardHeader className="pb-3">
        <CardTitle className="font-sora text-base">Company &amp; System Settings</CardTitle>
        <CardDescription>Business details plus the default tax and currency used on receipts and reports</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <Label className="text-xs">Company Name</Label>
            <Input value={form.company_name || ''} onChange={e => set('company_name', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Address</Label>
            <Textarea value={form.address || ''} onChange={e => set('address', e.target.value)} className="mt-1 text-sm" rows={2} />
          </div>
          <div>
            <Label className="text-xs">Contact Number</Label>
            <Input value={form.contact_number || ''} onChange={e => set('contact_number', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Email</Label>
            <Input value={form.email || ''} onChange={e => set('email', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">TIN</Label>
            <Input value={form.tin || ''} onChange={e => set('tin', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Tax Rate (%)</Label>
            <Input type="number" value={form.tax_rate} onChange={e => set('tax_rate', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Currency Code</Label>
            <Input value={form.currency || ''} onChange={e => set('currency', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Currency Symbol</Label>
            <Input value={form.currency_symbol || ''} onChange={e => set('currency_symbol', e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Receipt Footer</Label>
            <Textarea value={form.receipt_footer || ''} onChange={e => set('receipt_footer', e.target.value)} className="mt-1 text-sm" rows={2} />
          </div>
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