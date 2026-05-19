import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Plus, Edit, Trash2, Store, MapPin, Phone, User } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

const emptyForm = { name: '', code: '', address: '', contact_number: '', manager_name: '', is_commissary: false, status: 'active' };

export default function Branches() {
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: branches = [], isLoading } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });

  const saveMutation = useMutation({
    mutationFn: (data) => editId ? base44.entities.Branch.update(editId, data) : base44.entities.Branch.create(data),
    onSuccess: () => { qc.invalidateQueries(['branches']); setShowModal(false); toast({ title: editId ? 'Branch updated' : 'Branch created' }); },
  });
  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Branch.delete(id),
    onSuccess: () => { qc.invalidateQueries(['branches']); toast({ title: 'Branch deleted' }); },
  });

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Branches</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{branches.length} branches configured</p>
        </div>
        <Button size="sm" onClick={() => { setForm(emptyForm); setEditId(null); setShowModal(true); }}>
          <Plus className="w-4 h-4 mr-1.5" /> Add Branch
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {isLoading ? (
          Array(3).fill(0).map((_, i) => <div key={i} className="h-40 bg-muted animate-pulse rounded-xl" />)
        ) : branches.length === 0 ? (
          <div className="col-span-3 text-center py-12 text-muted-foreground text-sm">No branches yet. Add your first branch to get started.</div>
        ) : branches.map(branch => (
          <Card key={branch.id} className="border border-border hover:shadow-md transition-shadow">
            <CardContent className="p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 bg-primary/10 rounded-xl flex items-center justify-center">
                    <Store className="w-4.5 h-4.5 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">{branch.name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{branch.code}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {branch.is_commissary && <Badge className="text-[10px] bg-primary">Commissary</Badge>}
                  <Badge variant="outline" className={`text-[10px] ${branch.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : ''}`}>{branch.status}</Badge>
                </div>
              </div>
              <div className="space-y-1.5 text-xs text-muted-foreground">
                {branch.address && <p className="flex items-center gap-1.5"><MapPin className="w-3 h-3" />{branch.address}</p>}
                {branch.contact_number && <p className="flex items-center gap-1.5"><Phone className="w-3 h-3" />{branch.contact_number}</p>}
                {branch.manager_name && <p className="flex items-center gap-1.5"><User className="w-3 h-3" />Manager: {branch.manager_name}</p>}
              </div>
              <div className="mt-3 pt-3 border-t border-border flex justify-end gap-2">
                <button onClick={() => { setForm({ ...branch }); setEditId(branch.id); setShowModal(true); }} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                <button onClick={() => deleteMutation.mutate(branch.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit Branch' : 'New Branch'}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            {[{ key: 'name', label: 'Branch Name', colSpan: 2 }, { key: 'code', label: 'Branch Code' }, { key: 'manager_name', label: 'Manager Name' }, { key: 'contact_number', label: 'Contact Number' }, { key: 'address', label: 'Address', colSpan: 2 }].map(field => (
              <div key={field.key} className={field.colSpan === 2 ? 'col-span-2' : ''}>
                <Label className="text-xs">{field.label}</Label>
                <Input value={form[field.key] || ''} onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
            ))}
            <div className="col-span-2 flex items-center gap-3">
              <Switch checked={form.is_commissary} onCheckedChange={v => setForm(f => ({ ...f, is_commissary: v }))} />
              <Label className="text-sm">This is a Central Commissary</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Branch'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}