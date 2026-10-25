import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Plus, Edit, Trash2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { ROLE_LABELS, hashPassword } from '@/lib/settings';
import UserDialog from '@/components/settings/UserDialog';

export default function UsersTab() {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const { toast } = useToast();
  const qc = useQueryClient();
  const { reloadStaffUsers } = useAuth();

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['staff_users'],
    queryFn: () => base44.entities.StaffUser.list('-created_date', 500),
  });
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: () => base44.entities.Branch.filter({ status: 'active' }),
  });

  const saveMutation = useMutation({
    mutationFn: async ({ form, id }) => {
      const branch = branches.find(b => b.id === form.branch_id);
      const payload = {
        full_name: form.full_name,
        username: form.username,
        email: form.email,
        role: form.role,
        branch_id: form.branch_id || '',
        branch_name: branch ? branch.name : '',
        status: form.status,
      };
      if (form.password) payload.password = await hashPassword(form.password);
      return id ? base44.entities.StaffUser.update(id, payload) : base44.entities.StaffUser.create(payload);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['staff_users'] });
      await reloadStaffUsers();
      setShowModal(false);
      setEditing(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.StaffUser.delete(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['staff_users'] });
      await reloadStaffUsers();
    },
  });

  const handleSave = async (form) => {
    try {
      await saveMutation.mutateAsync({ form, id: editing?.id });
      toast({ title: editing ? 'Staff account updated' : 'Staff account created' });
    } catch (e) {
      toast({ title: 'Could not save account', variant: 'destructive' });
    }
  };

  const handleDelete = async (staff) => {
    if (!window.confirm(`Remove ${staff.full_name}'s access?`)) return;
    try {
      await deleteMutation.mutateAsync(staff.id);
      toast({ title: 'Staff account removed' });
    } catch (e) {
      toast({ title: 'Could not remove account', variant: 'destructive' });
    }
  };

  return (
    <Card className="border border-border">
      <CardContent className="p-0">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div>
            <p className="text-sm font-semibold">Staff Accounts</p>
            <p className="text-xs text-muted-foreground">{users.length} account{users.length === 1 ? '' : 's'} · each staff member signs in with their own login</p>
          </div>
          <Button size="sm" onClick={() => { setEditing(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> Add Staff
          </Button>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {['Staff', 'Username', 'Role', 'Branch', 'Status', ''].map(h => (
                <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="px-4 py-6 text-sm text-muted-foreground">Loading accounts...</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">No staff accounts yet — add your first staff login.</td></tr>
            ) : users.map(staff => (
              <tr key={staff.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                <td className="px-4 py-3">
                  <p className="font-medium">{staff.full_name}</p>
                  {staff.email && <p className="text-xs text-muted-foreground">{staff.email}</p>}
                </td>
                <td className="px-4 py-3 text-xs">{staff.username}</td>
                <td className="px-4 py-3"><Badge variant="outline" className="text-[10px]">{ROLE_LABELS[staff.role] || staff.role}</Badge></td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{staff.branch_name || 'All branches'}</td>
                <td className="px-4 py-3">
                  <Badge variant="outline" className={staff.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]' : 'text-[10px]'}>
                    {staff.status || 'active'}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    <button onClick={() => { setEditing(staff); setShowModal(true); }} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleDelete(staff)} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>

      <UserDialog
        open={showModal}
        onOpenChange={(o) => { setShowModal(o); if (!o) setEditing(null); }}
        initial={editing}
        branches={branches}
        isSaving={saveMutation.isPending}
        onSave={handleSave}
      />
    </Card>
  );
}