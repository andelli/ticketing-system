import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Search, UserCheck, UserX, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useOrgConfig } from '@/hooks/useOrgName';
import type { ManagedUser, Role } from '@/lib/types';

type FormState = {
  name: string;
  email: string;
  password: string;
  role: Role;
  title: string;
  division: string;
  active: boolean;
};

const emptyForm: FormState = {
  name: '',
  email: '',
  password: '',
  role: 'ENGINEER',
  title: '',
  division: '',
  active: true,
};

function timeAgo(iso?: string | null): string {
  if (!iso) return 'never';
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return 'never';
  const s = Math.max(0, Math.floor(diff / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function isOnline(iso?: string | null): boolean {
  if (!iso) return false;
  return Date.now() - new Date(iso).getTime() < 5 * 60 * 1000;
}

export function UsersPanel() {
  const { user: me } = useAuth();
  const { divisions } = useOrgConfig();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<{ users: ManagedUser[] }>('/api/users'),
    refetchInterval: 30_000,
  });

  const users = data?.users ?? [];
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return users;
    return users.filter((u) =>
      [u.name, u.email, u.division, u.role].filter(Boolean).some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [users, search]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['engineers'] });
    queryClient.invalidateQueries({ queryKey: ['staff'] });
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, division: divisions[0] ?? '' });
    setOpen(true);
  };

  const openEdit = (u: ManagedUser) => {
    setEditing(u);
    setForm({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
      title: u.title ?? '',
      division: u.division ?? divisions[0] ?? '',
      active: u.active,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() || !form.email.trim()) {
      toast.error('Name and email are required');
      return;
    }
    if (!editing && form.password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (form.password && form.password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        title: form.title.trim(),
        division: form.division,
        active: form.active,
      };
      if (form.password) body.password = form.password;

      if (editing) {
        await api.put(`/api/users/${editing.id}`, body);
        toast.success('User updated');
      } else {
        await api.post('/api/users', body);
        toast.success('User created');
      }
      invalidate();
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save user');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: ManagedUser) => {
    if (u.id === me?.id) {
      toast.error('You cannot deactivate your own account');
      return;
    }
    if (u.active && !window.confirm(`Deactivate user ${u.name}?`)) return;
    try {
      await api.put(`/api/users/${u.id}`, { active: !u.active });
      toast.success(u.active ? 'User deactivated' : 'User activated');
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to change user status');
    }
  };

  const isSelf = editing?.id === me?.id;
  const divisionOptions =
    form.division && !divisions.includes(form.division) ? [form.division, ...divisions] : divisions;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>Users &amp; Roles</CardTitle>
          <CardDescription>
            Manage NOC staff accounts, ENGINEER/MANAGER roles, divisions, and password resets.
          </CardDescription>
        </div>
        <Button onClick={openCreate} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Add User
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or division…"
            className="h-11 pl-9"
          />
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading users…
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-10 text-sm text-muted-foreground">
            <Users className="h-6 w-6" /> No matching users.
          </div>
        ) : (
          <div className="divide-y divide-border rounded-md border border-border">
            {filtered.map((u) => {
              const self = u.id === me?.id;
              return (
                <div key={u.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                      {u.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium">{u.name}</span>
                        {self && <Badge variant="outline" className="text-[9px]">You</Badge>}
                      </div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">{u.email}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                    {u.title ? <Badge variant="outline" className="text-[10px]">{u.title}</Badge> : null}
                    <Badge variant={u.role === 'MANAGER' ? 'purple' : 'info'}>
                      {u.role === 'MANAGER' ? 'Manager' : 'Engineer'}
                    </Badge>
                    <Badge variant={u.active ? 'success' : 'muted'}>{u.active ? 'Active' : 'Inactive'}</Badge>
                    <span
                      className="flex items-center gap-1 text-[11px] text-muted-foreground"
                      title={`Last login: ${u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'never'}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${isOnline(u.lastActiveAt) ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`}
                      />
                      {isOnline(u.lastActiveAt) ? 'Online' : `Last active ${timeAgo(u.lastActiveAt)}`}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{u.division ?? '—'}</span>
                    <span className="text-[11px] text-muted-foreground">
                      · {u._count?.workingTickets ?? 0} tickets
                    </span>
                    <div className="ml-auto flex items-center gap-1">
                      <Button variant="ghost" size="iconSm" onClick={() => openEdit(u)} title="Edit user">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        onClick={() => void toggleActive(u)}
                        disabled={self}
                        title={u.active ? 'Deactivate' : 'Activate'}
                        className={u.active ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}
                      >
                        {u.active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit User' : 'Add User'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update user details, role, or reset password.' : 'Create a new NOC staff account.'}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Name *</Label>
              <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Full name" />
            </div>
            <div className="grid gap-1.5">
              <Label>Email *</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="name@ipcore.local"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>{editing ? 'Reset Password (optional)' : 'Password *'}</Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder={editing ? 'Leave blank to keep unchanged' : 'At least 8 characters'}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Role Name / Title</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Core Network Engineer, NOC Shift Lead"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Permission</Label>
                <Select
                  value={form.role}
                  onValueChange={(v) => setForm((f) => ({ ...f, role: v as Role }))}
                  disabled={isSelf}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ENGINEER">Engineer</SelectItem>
                    <SelectItem value="MANAGER">Manager</SelectItem>
                  </SelectContent>
                </Select>
                {isSelf && <p className="text-[10px] text-muted-foreground">You cannot change your own permission.</p>}
              </div>
              <div className="grid gap-1.5">
                <Label>Division</Label>
                <Select value={form.division} onValueChange={(v) => setForm((f) => ({ ...f, division: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {divisionOptions.map((d) => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {editing && (
              <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <div>
                  <div className="text-sm font-medium">Account Status</div>
                  <div className="text-[11px] text-muted-foreground">
                    Inactive users cannot sign in, but their ticket history is preserved.
                  </div>
                </div>
                <Switch
                  checked={form.active}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))}
                  disabled={isSelf}
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editing ? 'Save Changes' : 'Create User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
