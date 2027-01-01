import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Croissant, Lock, User, Eye, EyeOff, ArrowRight, ShieldCheck, Store } from 'lucide-react';

const LOGIN_ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'owner', label: 'Owner' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'manager', label: 'Manager' },
  { value: 'production_staff', label: 'Production Staff' },
];

export default function Login() {
  const { login, completeLogin, logout, clearAuthError, authError, pendingBranchConfirmation } = useAuth();
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    clearAuthError();
    if (!selectedRole) {
      setError('Choose your account role before signing in.');
      return;
    }

    setLoading(true);
    try {
      const result = await login(username.trim(), password, selectedRole);
      if (!result.success) {
        setError(result.error);
        return;
      }

      if (['owner', 'cashier'].includes(selectedRole)) {
        // AuthContext holds this role's token outside localStorage until branch confirmation.
        return;
      }

      const completion = await completeLogin(selectedRole);
      if (!completion.success) setError(completion.error);
      else if (selectedRole === 'admin') navigate('/global', { replace: true });
    } catch (submitError) {
      setError(submitError.message || 'Sign-in could not be completed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const confirmBranch = async () => {
    if (!pendingBranchConfirmation || confirming) return;
    setError('');
    setConfirming(true);
    try {
      const completion = await completeLogin(pendingBranchConfirmation.role, pendingBranchConfirmation.branchId);
      if (!completion.success) {
        setError(completion.error);
      }
    } finally {
      setConfirming(false);
    }
  };

  const useDifferentAccount = async () => {
    setError('');
    clearAuthError();
    setConfirming(true);
    try {
      await logout();
    } catch (logoutError) {
      setError(logoutError.message || 'Sign-out could not be completed. Please try again.');
    } finally {
      setConfirming(false);
    }
  };

  const displayedRole = pendingBranchConfirmation?.role || selectedRole;
  const selectedRoleLabel = LOGIN_ROLES.find(role => role.value === displayedRole)?.label;
  const visibleError = error || authError;

  return (
    <div className="min-h-screen flex items-stretch bg-background">
      {/* Left brand panel */}
      <div className="hidden lg:flex lg:w-1/2 relative bg-sidebar flex-col justify-between p-12 overflow-hidden">
        <div className="absolute inset-0 opacity-10" style={{
          backgroundImage: 'radial-gradient(circle at 20% 30%, hsl(25,90%,55%) 0%, transparent 50%), radial-gradient(circle at 80% 70%, hsl(25,90%,45%) 0%, transparent 50%)'
        }} />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center">
              <Croissant className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-sora font-bold text-white text-lg">Panaderia</span>
              <p className="text-sidebar-foreground text-xs opacity-60">ERP System</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 space-y-4">
          <h1 className="font-sora text-3xl font-bold text-white leading-tight">
            Bake smarter.<br />Manage everything.
          </h1>
          <p className="text-sidebar-foreground text-sm max-w-md opacity-80">
            Complete bakery management — POS, inventory, production planning, data-driven forecasting, and automated purchasing across all your branches.
          </p>
          <div className="flex items-center gap-2 text-sidebar-foreground text-xs opacity-60 pt-4">
            <ShieldCheck className="w-4 h-4" />
            <span>Secure local access · Admin protected</span>
          </div>
        </div>

        <div className="relative z-10 text-sidebar-foreground text-xs opacity-40">
          © 2026 Panaderia ERP. All rights reserved.
        </div>
      </div>

      {/* Login and branch confirmation stay in the existing form panel. */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          {/* Mobile logo */}
          <div className="flex lg:hidden items-center gap-3 mb-8 justify-center">
            <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center">
              <Croissant className="w-5 h-5 text-white" />
            </div>
            <span className="font-sora font-bold text-foreground text-lg">Panaderia</span>
          </div>

          <div className="mb-8">
            <h2 className="font-sora text-xl font-bold text-foreground">
              {pendingBranchConfirmation ? 'Confirm your branch' : 'Welcome back'}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {pendingBranchConfirmation
                ? `Confirm your assigned branch to continue as ${selectedRoleLabel}.`
                : 'Sign in to your staff account'}
            </p>
          </div>

          {pendingBranchConfirmation ? (
            <section className="space-y-4" aria-label="Assigned branch confirmation">
              <div className="rounded-xl border border-primary/40 bg-primary/5 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Store className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">Assigned store / branch</p>
                    <p className="mt-1 break-words text-base font-semibold text-foreground">{pendingBranchConfirmation.branchName}</p>
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Branch access is tied to your authenticated account. You can continue only with this assigned branch.
              </p>

              {visibleError && (
                <div role="alert" aria-live="assertive" className="text-xs text-destructive bg-destructive/5 border border-destructive/20 rounded-lg px-3 py-2">
                  {visibleError}
                </div>
              )}

              <Button type="button" className="w-full h-10" onClick={confirmBranch} disabled={confirming}>
                {confirming ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Confirming branch…
                  </span>
                ) : (
                  <>Confirm branch and continue <ArrowRight className="w-4 h-4 ml-2" /></>
                )}
              </Button>
              <Button type="button" variant="outline" className="w-full h-10" onClick={useDifferentAccount} disabled={confirming}>
                Use a different account
              </Button>
            </section>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <fieldset className="space-y-2" disabled={loading}>
                <legend className="text-xs font-medium">Choose your account role</legend>
                <div className="grid grid-cols-3 gap-2">
                  {LOGIN_ROLES.map(role => {
                    const isSelected = selectedRole === role.value;
                    return (
                      <button
                        key={role.value}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => { setSelectedRole(role.value); setError(''); clearAuthError(); }}
                        className={`min-h-10 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isSelected
                          ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                          : 'border-border bg-card text-foreground hover:border-primary/60 hover:bg-primary/5'}`}
                      >
                        {role.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="space-y-2">
                <Label htmlFor="username" className="text-xs font-medium">Username</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="username"
                    type="text"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="Enter username"
                    className="pl-9 h-10"
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password" className="text-xs font-medium">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter password"
                    className="pl-9 pr-9 h-10"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {visibleError && (
                <div role="alert" aria-live="assertive" className="text-xs text-destructive bg-destructive/5 border border-destructive/20 rounded-lg px-3 py-2">
                  {visibleError}
                </div>
              )}

              <Button type="submit" className="w-full h-10" disabled={loading}>
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Signing in…
                  </span>
                ) : (
                  <>Sign In <ArrowRight className="w-4 h-4 ml-2" /></>
                )}
              </Button>
            </form>
          )}

          <div className="mt-6 pt-6 border-t border-border text-center">
            <p className="text-xs text-muted-foreground">
              Staff access only · Contact your system administrator
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
