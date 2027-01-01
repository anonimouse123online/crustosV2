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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import UserDialog from '@/components/settings/UserDialog';

export default function UsersTab() {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [activationLink, setActivationLink] = useState('');
  const [usernameTarget, setUsernameTarget] = useState(null);
  const [adminEditField, setAdminEditField] = useState('username');
  const [adminEditDraft, setAdminEditDraft] = useState('');
  const [adminEditError, setAdminEditError] = useState('');
  const { toast } = useToast();
  const qc = useQueryClient();
  const { reloadStaffUsers, refreshUser, user } = useAuth();
  const isOwner = user?.role === 'owner';

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['staff_users'],
    queryFn: () => api.entities.StaffUser.list('-created_date', 500),
  });
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.entities.Branch.filter({ status: 'active' }),
  });
  const saveMutation = useMutation({
    mutationFn: /** @param {{form: Record<string, any>, id?: string}} variables */ async ({ form, id }) => {
      const payload = {
        full_name: form.full_name,
        username: form.username,
        email: form.email?.trim() || null,
        role: form.role,
        branch_id: isOwner ? user.branch_id : form.branch_id || '',
        ...(form.status === 'active' || form.status === 'inactive' ? { status: form.status } : {}),
      };
      if (form.password) payload.password = form.password;
      if (isOwner && form.password) payload.confirm_password = form.confirm_password;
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
  const usernameMutation = useMutation({
    mutationFn: ({ id, username }) => api.account.updateSuperAdminUsername(id, username),
  });
  const staffNameMutation = useMutation({
    mutationFn: ({ id, fullName }) => api.account.updateSuperAdminName(id, fullName),
  });
  const isAdminEditSaving = usernameMutation.isPending || staffNameMutation.isPending;

  const handleSave = async (form) => {
    try {
      await saveMutation.mutateAsync({ form, id: editing?.id });
      const description = editing?.status === 'pending' && form.password
        ? 'Account activated. The staff member can sign in with the username and password you set.'
        : !editing && form.password
          ? 'Account is active. The staff member can sign in with the username and password you set.'
          : !editing
            ? 'Account is pending activation; the one-time link is shown on this page.'
            : undefined;
      toast({ title: editing ? 'Staff account updated' : 'Staff account created', description });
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

  const openUsernameEditor = staff => {
    setUsernameTarget(staff);
    setAdminEditField('username');
    setAdminEditDraft(staff.username || '');
    setAdminEditError('');
    usernameMutation.reset();
    staffNameMutation.reset();
  };

  const closeUsernameEditor = () => {
    setUsernameTarget(null);
    setAdminEditDraft('');
    setAdminEditError('');
    usernameMutation.reset();
    staffNameMutation.reset();
  };

  const handleAdminFieldSave = async event => {
    event.preventDefault();
    if (!usernameTarget) return;
    const value = adminEditDraft.trim();
    if (adminEditField === 'username') {
      if (!value) {
        setAdminEditError('Username cannot be blank.');
        return;
      }
      if (value.length < 3) {
        setAdminEditError('Username must be at least 3 characters.');
        return;
      }
      if (value.length > 80) {
        setAdminEditError('Username must be 80 characters or fewer.');
        return;
      }
    } else {
      if (!value) {
        setAdminEditError('Staff name cannot be blank.');
        return;
      }
      if (value.length > 160) {
        setAdminEditError('Staff name must be 160 characters or fewer.');
        return;
      }
    }

    const targetId = usernameTarget.id;
    const field = adminEditField;
    try {
      if (field === 'username') await usernameMutation.mutateAsync({ id: targetId, username: value });
      else await staffNameMutation.mutateAsync({ id: targetId, fullName: value });
      await Promise.allSettled([
        qc.invalidateQueries({ queryKey: ['staff_users'] }),
        reloadStaffUsers(),
      ]);
      let sessionRefreshed = true;
      if (targetId === user?.id) {
        try {
          await refreshUser();
        } catch {
          sessionRefreshed = false;
        }
      }
      closeUsernameEditor();
      toast({
        title: field === 'username' ? 'Super Administrator username updated' : 'Super Administrator staff name updated',
        description: targetId === user?.id && !sessionRefreshed
          ? `The ${field === 'username' ? 'username' : 'staff name'} is saved. Reload the page to refresh the displayed account information.`
          : field === 'username'
            ? `${value} can now be used to sign in with the existing password.`
            : 'The existing username and password are unchanged.',
      });
    } catch (error) {
      const message = error?.message || 'Please try again.';
      setAdminEditError(message);
      toast({ title: field === 'username' ? 'Could not update username' : 'Could not update staff name', description: message, variant: 'destructive' });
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
                    {user?.role === 'admin' && staff.role === 'admin' && <button type="button" aria-label={`Edit account fields for ${staff.full_name}`} title="Edit username or staff name" onClick={() => openUsernameEditor(staff)} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Edit className="w-4 h-4" /></button>}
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
      />

      <Dialog open={Boolean(usernameTarget)} onOpenChange={open => { if (!open) closeUsernameEditor(); }}>
        <DialogContent className="w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto sm:w-full">
          <DialogHeader>
            <DialogTitle>{adminEditField === 'username' ? 'Edit Super Administrator Username' : 'Edit Super Administrator Staff Name'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdminFieldSave} className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
              <p><span className="text-muted-foreground">Staff name: </span><span className="font-medium">{usernameTarget?.full_name}</span></p>
              <p className="mt-1 break-all"><span className="text-muted-foreground">Current username: </span><span className="font-medium">{usernameTarget?.username}</span></p>
            </div>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Choose the account field to edit">
              <Button type="button" variant={adminEditField === 'username' ? 'default' : 'outline'} className="min-h-10" aria-pressed={adminEditField === 'username'} disabled={isAdminEditSaving} onClick={() => { setAdminEditField('username'); setAdminEditDraft(usernameTarget?.username || ''); setAdminEditError(''); }}>Username</Button>
              <Button type="button" variant={adminEditField === 'staffName' ? 'default' : 'outline'} className="min-h-10" aria-pressed={adminEditField === 'staffName'} disabled={isAdminEditSaving} onClick={() => { setAdminEditField('staffName'); setAdminEditDraft(usernameTarget?.full_name || ''); setAdminEditError(''); }}>Staff name</Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="super-admin-edit-value">{adminEditField === 'username' ? 'New username' : 'New staff name'}</Label>
              <Input
                id="super-admin-edit-value"
                name={adminEditField === 'username' ? 'username' : 'fullName'}
                autoComplete={adminEditField === 'username' ? 'username' : 'name'}
                autoFocus
                maxLength={adminEditField === 'username' ? 80 : 160}
                value={adminEditDraft}
                onChange={event => { setAdminEditDraft(event.target.value); setAdminEditError(''); }}
                disabled={isAdminEditSaving}
                className="min-h-11 text-base"
              />
              <p className="text-xs text-muted-foreground">{adminEditField === 'username' ? 'Use 3 to 80 characters. The existing password and other account details will stay the same.' : 'Use 1 to 160 characters. Only the staff name will change; the username and password will stay the same.'}</p>
              {adminEditError && <p role="alert" className="text-sm text-destructive">{adminEditError}</p>}
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" className="min-h-11" disabled={isAdminEditSaving} onClick={closeUsernameEditor}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={isAdminEditSaving}>
                {isAdminEditSaving ? 'Saving...' : adminEditField === 'username' ? 'Save Username' : 'Save Staff Name'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
