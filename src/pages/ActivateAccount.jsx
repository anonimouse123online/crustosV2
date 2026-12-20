import { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function ActivateAccount() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault(); setMessage('');
    if (password.length < 12) return setMessage('Use at least 12 characters.');
    if (password !== confirm) return setMessage('Passwords do not match.');
    setBusy(true);
    try { const result = await api.account.activate(params.get('token') || '', password); setMessage(result.action === 'password_reset' ? `Password updated for ${result.username}. You can now sign in.` : `Account activated for ${result.username}. You can now sign in.`); setTimeout(() => navigate('/'), 1400); }
    catch (error) { setMessage(error.message || 'Activation link is invalid or expired.'); }
    finally { setBusy(false); }
  };
  return <main className="min-h-screen grid place-items-center p-6"><form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6"><div><h1 className="text-xl font-sora font-bold">Activate your account</h1><p className="mt-1 text-sm text-muted-foreground">Choose a password with at least 12 characters.</p></div><div><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required /></div><div><Label htmlFor="confirm-password">Confirm password</Label><Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required /></div>{message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}<Button className="w-full" disabled={busy}>{busy ? 'Activating…' : 'Set password and activate'}</Button></form></main>;
}
