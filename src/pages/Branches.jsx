import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Plus, Edit, Trash2, Store, MapPin, Phone, User, Eye, EyeOff } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { buildBranchFormPayload } from '@/lib/branch-form';

const emptyForm = { name: '', code: '', address: '', contact_number: '', manager_name: '', is_commissary: false, status: 'active' };

export default function Branches() {
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [ownerTarget, setOwnerTarget] = useState(null);
  const [ownerForm, setOwnerForm] = useState({ full_name: '', username: '', email: '', password: '', confirm_password: '' });
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [showOwnerConfirmPassword, setShowOwnerConfirmPassword] = useState(false);
  const [activationUrl, setActivationUrl] = useState('');
  const ownerRequestInFlight = useRef(false);
  const ownerAssignedAfterSuccess = useRef(new Set());
  const { toast } = useToast();
  const { user, refreshUser } = useAuth();
  const isAdmin = user?.role === 'admin';
  const qc = useQueryClient();
  const { data: provisioningMode, isLoading: provisioningModeLoading, isError: provisioningModeError } = useQuery({ queryKey: ['account_provisioning_mode'], queryFn: api.account.provisioningMode, enabled: isAdmin });
  const devPasswordProvisioning = provisioningMode?.enabled === true;
  const ownerEmailValid = !ownerForm.email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerForm.email.trim());

  const { data: branches = [], isLoading } = useQuery({ queryKey: ['branches'], queryFn: () => api.entities.Branch.list('-created_date', 1000) });

  const saveMutation = useMutation({
    mutationFn: /** @param {{id: string | null, data: Record<string, any>}} variables */ ({ id, data }) => id ? api.entities.Branch.update(id, data) : api.entities.Branch.create(data),
    onSuccess: async (_result, variables) => {
      await Promise.all([
        qc.invalidateQueries(),
        variables.id && variables.id === user?.operational_branch_id && refreshUser ? refreshUser().catch(() => null) : Promise.resolve(),
      ]);
      setShowModal(false);
      toast({ title: variables.id ? 'Branch updated' : 'Branch created' });
    },
    onError: error => toast({ title: 'Could not save branch', description: error.message, variant: 'destructive' }),
  });
  const deleteMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => api.entities.Branch.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['branches'] }); toast({ title: 'Branch deleted' }); },
  });
  const statusMutation = useMutation({
    mutationFn: /** @param {{id: string, status: string}} variables */ ({ id, status }) => api.entities.Branch.update(id, { status }),
    onSuccess: async (_branch, variables) => {
      await Promise.all([
        qc.invalidateQueries(),
        refreshUser ? refreshUser().catch(() => null) : Promise.resolve(),
      ]);
      toast({ title: variables.status === 'active' ? 'Branch activated' : 'Branch deactivated' });
    },
    onError: error => toast({ title: 'Could not update branch status', description: error.message, variant: 'destructive' }),
  });
  const ownerMutation = useMutation({
    mutationFn: /** @param {{id: string, data: Record<string, any>}} variables */ ({ id, data }) => api.branches.assignOwner(id, data),
    onSuccess: (result, variables) => {
      ownerAssignedAfterSuccess.current.add(variables.id);
      setOwnerForm({ full_name: '', username: '', email: '', password: '', confirm_password: '' });
      setShowOwnerPassword(false); setShowOwnerConfirmPassword(false);
      qc.invalidateQueries({ queryKey: ['branches'] });
      if (result.activation_url) { setActivationUrl(result.activation_url); toast({ title: 'Branch owner assigned', description: 'Copy the one-time activation link from this dialog.' }); }
      else { setOwnerTarget(null); toast({ title: 'Branch owner created and assigned', description: 'The owner can sign in immediately.' }); }
    },
    onError: error => toast({ title: 'Could not assign branch owner', description: error.message, variant: 'destructive' }),
  });
  const submitOwner = () => {
    if (ownerRequestInFlight.current || !ownerTarget || ownerAssignedAfterSuccess.current.has(ownerTarget.id)) return;
    ownerRequestInFlight.current = true;
    ownerMutation.mutate({ id: ownerTarget.id, data: { full_name: ownerForm.full_name.trim(), username: ownerForm.username.trim(), email: ownerForm.email.trim() || null, password: ownerForm.password, confirm_password: ownerForm.confirm_password } }, {
      onSettled: () => { ownerRequestInFlight.current = false; },
    });
  };
  const filteredBranches = branches.filter(branch => (statusFilter === 'all' || branch.status === statusFilter) && `${branch.name} ${branch.code} ${branch.address || ''}`.toLowerCase().includes(search.toLowerCase()));
  const activeBranches = branches.filter(branch => branch.status === 'active').length;
  const submitBranch = () => {
    if (!form.name?.trim()) return;
    const original = editId ? branches.find(branch => branch.id === editId) : null;
    const data = buildBranchFormPayload(form, original);
    if (editId && Object.keys(data).length === 0) { setShowModal(false); return; }
    saveMutation.mutate({ id: editId, data });
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Branches</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{branches.length} branches configured</p>
        </div>
        {isAdmin && <Button size="sm" onClick={() => { setForm(emptyForm); setEditId(null); setShowModal(true); }}>
          <Plus className="w-4 h-4 mr-1.5" /> Add Branch
        </Button>}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total branches</p><p className="text-xl font-semibold">{branches.length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Active branches</p><p className="text-xl font-semibold">{activeBranches}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Operational summaries</p><p className="text-sm font-medium">Available in branch dashboards</p></CardContent></Card>
      </div>
      <div className="flex flex-wrap gap-2"><Input className="max-w-sm" placeholder="Search branches" value={search} onChange={e => setSearch(e.target.value)} /><select className="h-9 rounded-md border bg-background px-3 text-sm" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {isLoading ? (
          Array(3).fill(0).map((_, i) => <div key={i} className="h-40 bg-muted animate-pulse rounded-xl" />)
        ) : filteredBranches.length === 0 ? (
          <div className="col-span-3 text-center py-12 text-muted-foreground text-sm">No branches yet. Add your first branch to get started.</div>
        ) : filteredBranches.map(branch => (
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
                {branch.owner && <p className="flex items-center gap-1.5"><User className="w-3 h-3" />Owner: {branch.owner.full_name}</p>}
                {branch.code.startsWith('CRUSTOS-DEMO-V1-') && <p className="text-amber-700 font-medium">Demo data — fictional sample branch</p>}
              </div>
              <div className="mt-3 pt-3 border-t border-border flex flex-wrap justify-end gap-2">
                <Button asChild size="sm" variant="outline"><Link to={`/branches/${encodeURIComponent(branch.id)}/dashboard`}>View Dashboard</Link></Button>
                {isAdmin && branch.status === 'inactive' && <Button size="sm" variant="outline" className="min-h-10" aria-label={`Activate branch ${branch.name}`} disabled={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: branch.id, status: 'active' })}>
                  {statusMutation.isPending && statusMutation.variables?.id === branch.id ? 'Activating...' : 'Activate'}
                </Button>}
                {isAdmin && <><Button size="icon" variant="ghost" aria-label="Edit branch" onClick={() => { setForm({ ...branch }); setEditId(branch.id); setShowModal(true); }}><Edit className="w-3.5 h-3.5" /></Button>
                <Button size="icon" variant="ghost" aria-label="Manage owner" onClick={() => { setOwnerTarget(branch); setOwnerForm({ full_name: '', username: '', email: '', password: '', confirm_password: '' }); setShowOwnerPassword(false); setShowOwnerConfirmPassword(false); setActivationUrl(''); }}><User className="w-3.5 h-3.5" /></Button>
                <Button size="icon" variant="ghost" aria-label="Deactivate branch" onClick={() => deleteMutation.mutate(branch.id)}><Trash2 className="w-3.5 h-3.5" /></Button></>}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit Branch' : 'New Branch'}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2 max-[639px]:grid-cols-1">
            {[{ key: 'name', label: 'Branch Name', colSpan: 2 }, { key: 'code', label: 'Branch Code' }, { key: 'manager_name', label: 'Manager Name' }, { key: 'contact_number', label: 'Contact Number' }, { key: 'address', label: 'Address', colSpan: 2 }].map(field => (
              <div key={field.key} className={field.colSpan === 2 ? 'col-span-2' : ''}>
                <Label className="text-xs">{field.label}</Label>
                <Input aria-label={field.label} required={field.key === 'name' || field.key === 'code'} maxLength={field.key === 'name' ? 160 : undefined} value={form[field.key] || ''} onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
            ))}
            <div className="col-span-2 flex items-center gap-3">
              <Switch checked={form.is_commissary} onCheckedChange={v => setForm(f => ({ ...f, is_commissary: v }))} />
              <Label className="text-sm">This is a Central Commissary</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={submitBranch} disabled={saveMutation.isPending || !form.name?.trim() || !form.code?.trim()}>
              {saveMutation.isPending ? 'Saving...' : 'Save Branch'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(ownerTarget)} onOpenChange={open => { if (!open) { setOwnerTarget(null); setActivationUrl(''); setOwnerForm({ full_name: '', username: '', email: '', password: '', confirm_password: '' }); setShowOwnerPassword(false); setShowOwnerConfirmPassword(false); } }}>
        <DialogContent className="max-w-md"><DialogHeader><DialogTitle className="font-sora">Assign owner · {ownerTarget?.name}</DialogTitle></DialogHeader>
          {activationUrl ? <div className="space-y-3"><p className="text-sm">Share this one-time activation link with the owner. It expires in 48 hours and is not shown again.</p><Input readOnly value={activationUrl} onFocus={e => e.target.select()} /><p className="break-all text-xs text-muted-foreground">Copy and deliver this link securely.</p></div> : <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div className="sm:col-span-2"><Label>Owner name *</Label><Input autoComplete="name" value={ownerForm.full_name} onChange={e => setOwnerForm(value => ({ ...value, full_name: e.target.value }))} /></div>
            <div><Label>Username *</Label><Input autoComplete="username" value={ownerForm.username} onChange={e => setOwnerForm(value => ({ ...value, username: e.target.value }))} /></div>
            <div><Label>Email (optional)</Label><Input type="email" autoComplete="email" value={ownerForm.email} onChange={e => setOwnerForm(value => ({ ...value, email: e.target.value }))} /></div>
            {devPasswordProvisioning ? <>
              <div><Label>Password *</Label><div className="relative"><Input className="pr-10" type={showOwnerPassword ? 'text' : 'password'} autoComplete="new-password" value={ownerForm.password} onChange={e => setOwnerForm(value => ({ ...value, password: e.target.value }))} /><button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label={showOwnerPassword ? 'Hide password' : 'Show password'} onClick={() => setShowOwnerPassword(value => !value)}>{showOwnerPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>
              <div><Label>Confirm password *</Label><div className="relative"><Input className="pr-10" type={showOwnerConfirmPassword ? 'text' : 'password'} autoComplete="new-password" value={ownerForm.confirm_password} onChange={e => setOwnerForm(value => ({ ...value, confirm_password: e.target.value }))} /><button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label={showOwnerConfirmPassword ? 'Hide confirmation' : 'Show confirmation'} onClick={() => setShowOwnerConfirmPassword(value => !value)}>{showOwnerConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>
              <p className="sm:col-span-2 text-xs text-muted-foreground">Development mode: This owner account will be activated immediately. Email verification is not required.</p>
              {ownerForm.password && ownerForm.password.length < 12 && <p className="sm:col-span-2 text-xs text-destructive">Use at least 12 characters.</p>}
              {ownerForm.confirm_password && ownerForm.password !== ownerForm.confirm_password && <p className="sm:col-span-2 text-xs text-destructive">Passwords do not match.</p>}
            </> : <p className="sm:col-span-2 text-xs text-destructive">{provisioningModeLoading ? 'Checking the backend development provisioning setting…' : provisioningModeError ? 'Could not verify backend provisioning settings. Refresh the page before creating an owner.' : 'Direct password creation is disabled. Set NODE_ENV=development and ALLOW_DEV_PASSWORD_PROVISIONING=true in backend/.env, then restart the backend. No pending owner account will be created.'}</p>}
          </div>}
          {ownerTarget?.owner && !activationUrl && <p className="text-xs text-destructive">This branch already has owner {ownerTarget.owner.full_name || ownerTarget.owner.fullName}. Existing account and ownership are unchanged. Use the account recovery workflow if this owner cannot sign in.</p>}
          {!ownerEmailValid && !activationUrl && <p className="text-xs text-destructive">Enter a valid email address or leave it blank.</p>}
          <DialogFooter>{activationUrl ? <Button onClick={() => { setOwnerTarget(null); setActivationUrl(''); }}>Done</Button> : <><Button variant="outline" onClick={() => setOwnerTarget(null)}>Cancel</Button><Button disabled={!devPasswordProvisioning || provisioningModeLoading || provisioningModeError || ownerTarget?.owner || ownerAssignedAfterSuccess.current.has(ownerTarget?.id) || ownerMutation.isPending || ownerRequestInFlight.current || !ownerForm.full_name.trim() || !ownerForm.username.trim() || !ownerEmailValid || ownerForm.password.length < 12 || ownerForm.password !== ownerForm.confirm_password} onClick={submitOwner}>{ownerMutation.isPending || ownerRequestInFlight.current ? 'Creating...' : 'Create and Assign Owner'}</Button></>}</DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
