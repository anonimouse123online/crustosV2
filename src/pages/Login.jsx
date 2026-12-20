import { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Croissant, Lock, User, Eye, EyeOff, ArrowRight, ShieldCheck } from 'lucide-react';

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    setTimeout(async () => {
      const result = await login(username, password);
      if (!result.success) {
        setError(result.error);
      }
      setLoading(false);
    }, 400);
  };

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

      {/* Right login form */}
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
            <h2 className="font-sora text-xl font-bold text-foreground">Welcome back</h2>
            <p className="text-sm text-muted-foreground mt-1">Sign in to your staff account</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username" className="text-xs font-medium">Username</Label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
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
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="pl-9 pr-9 h-10"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="text-xs text-destructive bg-destructive/5 border border-destructive/20 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full h-10" disabled={loading}>
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  Sign In <ArrowRight className="w-4 h-4 ml-2" />
                </>
              )}
            </Button>
          </form>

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
