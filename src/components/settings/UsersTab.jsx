import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Plus, Edit, Trash2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { ROLE_LABELS } from '@/lib/settings';
import UserDialog from '@/components/settings/UserDialog';

export default function UsersTab() {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [activationLink, setActivationLink] = useState('');
  const { toast } = useToast();
  const qc = useQueryClient();
  const { reloadStaffUsers, user } = useAuth();
  const isOwner = user?.role === 'owner';

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['staff_users'],
    queryFn: () => api.entities.StaffUser.list('-created_date', 500),
  });
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.entities.Branch.filter({ status: 'active' }),
  });
  const { data: provisioningMode } = useQuery({ queryKey: ['account_provisioning_mode'], queryFn: api.account.provisioningMode });
  const devPasswordProvisioning = provisioningMode?.enabled === true;

  const saveMutation = useMutation({
    mutationFn: /** @param {{form: Record<string, any>, id?: string}} variables */ async ({ form, id }) => {
      const payload = {
        full_name: form.full_name,
        username: form.username,
        email: form.email?.trim() || null,
        role: form.role,
        branch_id: isOwner ? user.branch_id : form.branch_id || '',
        status: form.status,
      };
      if (form.password) payload.password = form.password;
      if (isOwner && devPasswordProvisioning) payload.confirm_password = form.confirm_password;
      return id ? api.entities.StaffUser.update(id, payload) : api.entities.StaffUser.create(payload);
    },
    onSuccess: async result => {
      setActivationLink(result?.activation_url || '');
      await qc.invalidateQueries({ queryKey: ['staff_users'] });
      await reloadStaffUsers();
      setShowModal(false);
      setEditing(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => api.entities.StaffUser.delete(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['staff_users'] });
      await reloadStaffUsers();
    },
  });
  const resendMutation = useMutation({ mutationFn: id => api.account.resendActivation(id), onSuccess: result => setActivationLink(result.activation_url || '') });
  const resetMutation = useMutation({ mutationFn: id => api.account.resetPassword(id), onSuccess: result => setActivationLink(result.activation_url || '') });

  const handleSave = async (form) => {
    try {
      await saveMutation.mutateAsync({ form, id: editing?.id });
      toast({ title: editing ? 'Staff account updated' : 'Staff account created', description: !editing && !form.password ? 'Account is pending activation; the one-time link is shown on this page.' : undefined });
    } catch (e) {
      toast({ title: 'Could not save account', description: e.message, variant: 'destructive' });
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
          <p className="text-sm font-semibold">{isOwner ? 'My Branch Staff' : 'Staff Accounts'}</p>
            <p className="text-xs text-muted-foreground">{users.length} account{users.length === 1 ? '' : 's'} · each staff member signs in with their own login</p>
          </div>
          <Button size="sm" onClick={() => { setActivationLink(''); setEditing(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> Add Staff
          </Button>
        </div>
        {activationLink && <div className="mx-4 mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3"><p className="text-sm font-medium">One-time activation link · expires in 48 hours</p><Input className="mt-2 bg-white" readOnly value={activationLink} onFocus={e => e.target.select()} /><p className="mt-1 text-xs text-muted-foreground">Deliver this link securely. It will not be shown again after leaving this page.</p></div>}

        <div className="mobile-table-scroll">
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
                    {staff.status === 'pending' && <button onClick={() => resendMutation.mutate(staff.id)} className="text-xs text-primary">Resend link</button>}
                    {staff.status === 'active' && staff.role !== 'admin' && <button onClick={() => resetMutation.mutate(staff.id)} className="text-xs text-primary">Reset password</button>}
                    {staff.role !== 'admin' && <button onClick={() => { setActivationLink(''); setEditing(staff); setShowModal(true); }} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>}
                    <button onClick={() => handleDelete(staff)} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </CardContent>

      <UserDialog
        open={showModal}
        onOpenChange={(o) => { setShowModal(o); if (!o) setEditing(null); }}
        initial={editing}
        branches={branches}
        isSaving={saveMutation.isPending}
        onSave={handleSave}
        isOwner={isOwner}
        devPasswordProvisioning={devPasswordProvisioning}
      />
    </Card>
  );
}
