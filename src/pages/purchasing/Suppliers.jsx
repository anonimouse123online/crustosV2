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
import { Plus, Search, Edit, Trash2, Star, Phone, Mail } from 'lucide-react';
import ImportExport from '@/components/ImportExport';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';

const PAYMENT_TERMS = ['cod', 'net7', 'net15', 'net30', 'net60'];
const emptyForm = { name: '', code: '', contact_person: '', email: '', phone: '', address: '', payment_terms: 'net30', status: 'active', notes: '' };

export default function Suppliers() {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const { toast } = useToast();
  const { user } = useAuth();
  const canManage = ['admin', 'manager'].includes(user?.role);
  const qc = useQueryClient();

  const { data: suppliers = [], isLoading } = useQuery({ queryKey: ['suppliers'], queryFn: () => api.entities.Supplier.list() });

  const saveMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => editId ? api.entities.Supplier.update(editId, data) : api.entities.Supplier.create(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['suppliers'] }); setShowModal(false); toast({ title: editId ? 'Supplier updated' : 'Supplier created' }); },
  });
  const deleteMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => api.entities.Supplier.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['suppliers'] }); toast({ title: 'Supplier deleted' }); },
  });

  const filtered = suppliers.filter(s => s.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Suppliers</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{suppliers.length} suppliers</p>
        </div>
        {canManage && <div className="flex items-center gap-2">
          <ImportExport entityName="Supplier" queryKey={['suppliers']} data={suppliers} filename="suppliers" columns={[
            { key: 'name' }, { key: 'code' }, { key: 'contact_person' }, { key: 'email' }, { key: 'phone' },
            { key: 'address' }, { key: 'payment_terms' }, { key: 'rating', type: 'number' }, { key: 'status' }, { key: 'notes' },
          ]} />
          <Button size="sm" onClick={() => { setForm(emptyForm); setEditId(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> Add Supplier
          </Button>
        </div>}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search suppliers..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {isLoading ? (
          Array(6).fill(0).map((_, i) => <div key={i} className="h-40 bg-muted animate-pulse rounded-xl" />)
        ) : filtered.length === 0 ? (
          <div className="col-span-3 text-center py-12 text-muted-foreground text-sm">No suppliers found</div>
        ) : filtered.map(supplier => (
          <Card key={supplier.id} className="border border-border hover:shadow-md transition-shadow">
            <CardContent className="p-4">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="font-semibold text-sm">{supplier.name}</p>
                  {supplier.code && <p className="text-xs text-muted-foreground">{supplier.code}</p>}
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className={`text-[10px] ${supplier.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : ''}`}>{supplier.status}</Badge>
                  {canManage && <>
                    <button onClick={() => { setForm({ ...supplier }); setEditId(supplier.id); setShowModal(true); }} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                    <button onClick={() => deleteMutation.mutate(supplier.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                  </>}
                </div>
              </div>
              <div className="space-y-1.5 text-xs text-muted-foreground">
                {supplier.contact_person && <p className="flex items-center gap-1.5"><span className="font-medium text-foreground">{supplier.contact_person}</span></p>}
                {supplier.phone && <p className="flex items-center gap-1.5"><Phone className="w-3 h-3" />{supplier.phone}</p>}
                {supplier.email && <p className="flex items-center gap-1.5"><Mail className="w-3 h-3" />{supplier.email}</p>}
              </div>
              <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
                <Badge variant="outline" className="text-[10px] uppercase">{supplier.payment_terms}</Badge>
                {supplier.rating && (
                  <div className="flex items-center gap-1">
                    <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                    <span className="text-xs font-medium">{supplier.rating}/5</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {canManage && <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit Supplier' : 'New Supplier'}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2 max-[639px]:grid-cols-1">
            {[{ key: 'name', label: 'Company Name', colSpan: 2 }, { key: 'code', label: 'Supplier Code' }, { key: 'contact_person', label: 'Contact Person' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' }, { key: 'address', label: 'Address', colSpan: 2 }].map(field => (
              <div key={field.key} className={field.colSpan === 2 ? 'col-span-2' : ''}>
                <Label className="text-xs">{field.label}</Label>
                <Input value={form[field.key] || ''} onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
            ))}
            <div>
              <Label className="text-xs">Payment Terms</Label>
              <Select value={form.payment_terms} onValueChange={v => setForm(f => ({ ...f, payment_terms: v }))}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{PAYMENT_TERMS.map(t => <SelectItem key={t} value={t} className="uppercase">{t.toUpperCase()}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Rating (1-5)</Label>
              <Input type="number" min="1" max="5" value={form.rating || ''} onChange={e => setForm(f => ({ ...f, rating: e.target.value }))} className="mt-1 h-8 text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </div>
  );
}
