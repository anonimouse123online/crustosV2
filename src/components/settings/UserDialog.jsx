import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { STAFF_ROLES } from '@/lib/settings';
import { Eye, EyeOff } from 'lucide-react';

const emptyForm = { full_name: '', username: '', password: '', email: '', role: 'cashier', branch_id: '', status: 'active' };

export default function UserDialog({ open, onOpenChange, initial, branches, isSaving, onSave, isOwner = false, devPasswordProvisioning = false }) {
  const [form, setForm] = useState(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const isEdit = !!initial;
  useEffect(() => { if (open) { setForm(initial ? { ...emptyForm, ...initial, password: '', confirm_password: '' } : { ...emptyForm, role: 'cashier' }); setShowPassword(false); setShowConfirmPassword(false); } else { setForm(emptyForm); setShowPassword(false); setShowConfirmPassword(false); } }, [open, initial, isOwner]);
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const roles = isOwner ? STAFF_ROLES.filter(role => ['cashier','production_staff'].includes(role.value)) : STAFF_ROLES;
  const requiresPassword = isOwner && devPasswordProvisioning && !isEdit;
  const emailValid = !form.email?.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  const canSave = form.full_name.trim() && form.username.trim() && emailValid && (requiresPassword ? form.password.length >= 12 && form.password === form.confirm_password : (!form.password || form.password.length >= 12));
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle className="font-sora">{isEdit ? 'Edit Staff Account' : 'New Staff Account'}</DialogTitle></DialogHeader>
    <div className="grid grid-cols-2 gap-3 py-2 max-[639px]:grid-cols-1">
      <div className="col-span-2"><Label className="text-xs">Full Name</Label><Input value={form.full_name} onChange={e => set('full_name', e.target.value)} className="mt-1 h-8 text-sm" /></div>
      <div><Label className="text-xs">Username</Label><Input value={form.username} onChange={e => set('username', e.target.value)} className="mt-1 h-8 text-sm" /></div>
      {(!isOwner || requiresPassword) && <div><Label className="text-xs">{isEdit ? 'New Password (blank = keep)' : requiresPassword ? 'Password *' : 'Password (optional)'}</Label><div className="relative mt-1"><Input type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={e => set('password', e.target.value)} className="h-8 pr-10 text-sm" /><button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>}
      <div><Label className="text-xs">Email (optional)</Label><Input type="email" autoComplete="email" value={form.email || ''} onChange={e => set('email', e.target.value)} className="mt-1 h-8 text-sm" />{!emailValid && <p className="mt-1 text-xs text-destructive">Enter a valid email or leave it blank.</p>}</div>
      {requiresPassword && <div><Label className="text-xs">Confirm Password *</Label><div className="relative mt-1"><Input type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" value={form.confirm_password || ''} onChange={e => set('confirm_password', e.target.value)} className="h-8 pr-10 text-sm" /><button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label={showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'} onClick={() => setShowConfirmPassword(value => !value)}>{showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>}
      <div><Label className="text-xs">Role</Label><Select value={form.role || roles[0]?.value} onValueChange={value => set('role', value)}><SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger><SelectContent>{roles.map(role => <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>)}</SelectContent></Select></div>
      {!isOwner && <div><Label className="text-xs">Assigned Branch</Label><Select value={form.branch_id || 'none'} onValueChange={value => set('branch_id', value === 'none' ? '' : value)}><SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No branch</SelectItem>{branches.map(branch => <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>)}</SelectContent></Select></div>}
      {!isOwner && <div><Label className="text-xs">Status</Label><Select value={form.status || 'active'} onValueChange={value => set('status', value)}><SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select></div>}
      {requiresPassword && <><p className="col-span-2 text-xs text-muted-foreground">Development mode: This employee can sign in immediately using the password you create.</p>{form.password && form.password.length < 12 && <p className="col-span-2 text-xs text-destructive">Use at least 12 characters.</p>}{form.confirm_password && form.password !== form.confirm_password && <p className="col-span-2 text-xs text-destructive">Passwords do not match.</p>}</>}
      {!isEdit && !requiresPassword && <p className="col-span-2 text-xs text-muted-foreground">Leave password blank to create a pending account and issue a one-time activation link.</p>}
    </div><DialogFooter><Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button><Button size="sm" disabled={!canSave || isSaving} onClick={() => onSave(form)}>{isSaving ? 'Saving…' : 'Save'}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
