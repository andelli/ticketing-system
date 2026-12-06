import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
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
import { useCategories } from '@/hooks/useCategories';
import { cn } from '@/lib/utils';
import type { TicketCategory } from '@/lib/types';

const FALLBACK_COLORS = ['blue', 'rose', 'emerald', 'amber', 'sky', 'violet', 'orange', 'teal', 'indigo', 'pink'];

type FormState = {
  code: string;
  name: string;
  color: string;
  description: string;
  active: boolean;
  sortOrder: string;
  requiresApproval: boolean;
  requiresReference: boolean;
};

const emptyForm: FormState = {
  code: '',
  name: '',
  color: 'blue',
  description: '',
  active: true,
  sortOrder: '0',
  requiresApproval: false,
  requiresReference: false,
};

export function CategoriesPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useCategories();
  const colors = data?.colors ?? FALLBACK_COLORS;
  const categories = data?.categories ?? [];

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TicketCategory | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['categories'] });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  };

  const openEdit = (c: TicketCategory) => {
    setEditing(c);
    setForm({
      code: c.code,
      name: c.name,
      color: c.color,
      description: c.description ?? '',
      active: c.active,
      sortOrder: String(c.sortOrder),
      requiresApproval: c.requiresApproval,
      requiresReference: c.requiresReference,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.code.trim() || !form.name.trim()) {
      toast.error('Category code and name are required');
      return;
    }
    if (form.code.trim().toUpperCase() === 'ALL') {
      toast.error('Code ALL is reserved for the "All" filter');
      return;
    }
    setSaving(true);
    try {
      const body = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        color: form.color,
        description: form.description.trim() || null,
        active: form.active,
        sortOrder: Number(form.sortOrder) || 0,
        requiresApproval: form.requiresApproval,
        requiresReference: form.requiresReference,
      };
      if (editing) {
        await api.put(`/api/categories/${editing.code}`, body);
        toast.success('Category updated');
      } else {
        await api.post('/api/categories', body);
        toast.success('Category created');
      }
      invalidate();
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save category');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: TicketCategory) => {
    try {
      await api.put(`/api/categories/${c.code}`, { active: !c.active });
      toast.success(c.active ? 'Category deactivated' : 'Category activated');
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to change category status');
    }
  };

  const remove = async (c: TicketCategory) => {
    if (!window.confirm(`Delete category ${c.code} · ${c.name}?`)) return;
    try {
      await api.del(`/api/categories/${c.code}`);
      toast.success('Category deleted');
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete category');
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>Ticket Categories</CardTitle>
          <CardDescription>
            Code, name, color, order, and workflow rules per category. The code is used in Ticket IDs and cannot be changed.
          </CardDescription>
        </div>
        <Button onClick={openCreate} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Add Category
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading categories…
          </div>
        ) : (
          <div className="divide-y divide-border rounded-md border border-border">
            {categories.map((c) => (
              <div key={c.code} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      'inline-flex h-9 min-w-12 items-center justify-center rounded border px-2 font-mono text-xs font-bold',
                      `border-${c.color}-200 bg-${c.color}-50 text-${c.color}-700 dark:border-${c.color}-800 dark:bg-${c.color}-950 dark:text-${c.color}-200`,
                    )}
                  >
                    {c.code}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{c.name}</span>
                      {!c.active && <Badge variant="muted" className="text-[9px]">Inactive</Badge>}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">{c.description || '—'}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                  <Badge variant="outline" className="font-mono text-[9px]">order {c.sortOrder}</Badge>
                  {c.requiresApproval && <Badge variant="warning" className="text-[9px]">Approval</Badge>}
                  {c.requiresReference && <Badge variant="info" className="text-[9px]">Ref required</Badge>}
                  <div className="ml-auto flex items-center gap-1">
                    <Switch checked={c.active} onCheckedChange={() => void toggleActive(c)} />
                    <Button variant="ghost" size="iconSm" onClick={() => openEdit(c)} title="Edit category">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="iconSm"
                      className="text-red-600 dark:text-red-400"
                      onClick={() => void remove(c)}
                      title="Delete category"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
            {categories.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-1 py-10 text-sm text-muted-foreground">
                <Tag className="h-6 w-6" /> No categories yet.
              </div>
            )}
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Category' : 'Add Category'}</DialogTitle>
            <DialogDescription>
              The code is used in Ticket IDs (`{'{CAT}'}`) and cannot be changed after creation.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Code *</Label>
                <Input
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="INC"
                  maxLength={12}
                  disabled={!!editing}
                  className="font-mono uppercase"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Name *</Label>
                <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Incident" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Color</Label>
                <Select value={form.color} onValueChange={(v) => setForm((f) => ({ ...f, color: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {colors.map((color) => (
                      <SelectItem key={color} value={color}>
                        <span className="inline-flex items-center gap-2">
                          <span className={cn('h-3 w-3 rounded-full', `bg-${color}-500`)} />
                          {color}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Order</Label>
                <Input
                  type="number"
                  value={form.sortOrder}
                  onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label>Description</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Short category description"
              />
            </div>

            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">Active</div>
                  <div className="text-[11px] text-muted-foreground">Inactive categories do not appear in create forms or filters.</div>
                </div>
                <Switch checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">Requires MANAGER approval</div>
                  <div className="text-[11px] text-muted-foreground">Tickets must be approved before work can start.</div>
                </div>
                <Switch checked={form.requiresApproval} onCheckedChange={(v) => setForm((f) => ({ ...f, requiresApproval: v }))} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">Reference required</div>
                  <div className="text-[11px] text-muted-foreground">At least one: Customer Service ID or Helpdesk Ticket ID.</div>
                </div>
                <Switch checked={form.requiresReference} onCheckedChange={(v) => setForm((f) => ({ ...f, requiresReference: v }))} />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editing ? 'Save Changes' : 'Create Category'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
