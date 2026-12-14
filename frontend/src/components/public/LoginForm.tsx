import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2, LogIn, ShieldCheck, UserCog, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { envLabel } from '@/lib/env';
import type { DemoUser } from '@/lib/types';

interface DemoResponse {
  enabled: boolean;
  password?: string;
  users: DemoUser[];
}

export function LoginForm() {
  const navigate = useNavigate();
  const { login, demoLogin } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);

  const { data: demo } = useQuery({
    queryKey: ['demo-users'],
    queryFn: () => api.get<DemoResponse>('/api/auth/demo-users'),
  });

  const after = (role: string) => navigate(role === 'MANAGER' ? '/dashboard' : '/overview');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error('Email and password are required');
      return;
    }
    setLoading(true);
    try {
      const u = await login(email, password);
      toast.success(`Welcome, ${u.name}`);
      after(u.role);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const quick = async (u: DemoUser) => {
    setDemoLoading(u.id);
    try {
      const res = await demoLogin(u.email);
      toast.success(`Demo login as ${res.name}`);
      after(res.role);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-1.5">
          <Label htmlFor="email">NOC Staff Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="name@ipcore.local"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
          Sign in to Workspace
        </Button>
      </form>

      {demo?.enabled && demo.users.length > 0 && (
        <div className="rounded-md border border-dashed border-border bg-surface p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />
            Staging mode · one-click demo login
            {demo.password && <span className="ml-auto font-mono text-[10px] opacity-70">pwd: {demo.password}</span>}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {demo.users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => void quick(u)}
                disabled={!!demoLoading}
                className="flex items-center gap-2 rounded border border-border bg-background px-2 py-1.5 text-left text-xs transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50"
              >
                {u.role === 'MANAGER' ? (
                  <UserCog className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                ) : (
                  <Wrench className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                )}
                <span className="min-w-0 flex-1 truncate">{u.name}</span>
                <Badge variant={u.role === 'MANAGER' ? 'purple' : 'info'} className="text-[9px]">
                  {u.role === 'MANAGER' ? 'MGR' : 'ENG'}
                </Badge>
                {demoLoading === u.id && <Loader2 className="h-3 w-3 animate-spin" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
