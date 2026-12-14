import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Paperclip, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AttachmentPill } from '@/components/AttachmentViewer';
import { api, uploadFiles } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCategories } from '@/hooks/useCategories';
import { useOrgConfig } from '@/hooks/useOrgName';
import type { Category, Priority, Ticket } from '@/lib/types';

interface NewTicketDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated?: (ticket: Ticket) => void;
}

export function NewTicketDialog({ open, onOpenChange, onCreated }: NewTicketDialogProps) {
  const { user } = useAuth();
  const { divisions } = useOrgConfig();
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attachments, setAttachments] = useState<import('@/lib/types').Attachment[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    category: 'INC' as Category,
    priority: 'P3' as Priority,
    title: '',
    description: '',
    requesterName: user?.name ?? '',
    requesterDivision: user?.division ?? divisions[0] ?? '',
    customerServiceId: '',
    helpdeskTicketId: '',
    complexityWeight: '3',
  });

  const { data: categoryData } = useCategories();
  const categories = (categoryData?.categories ?? []).filter((c) => c.active);
  const selectedCategory = categories.find((c) => c.code === form.category);
  const requiresReference = selectedCategory?.requiresReference ?? false;
  const requiresApproval = selectedCategory?.requiresApproval ?? false;

  useEffect(() => {
    if (open && categories.length > 0 && !categories.some((c) => c.code === form.category)) {
      setForm((f) => ({ ...f, category: categories[0].code }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, categoryData, form.category]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const reset = () =>
    setForm({
      category: categories[0]?.code ?? 'INC',
      priority: 'P3',
      title: '',
      description: '',
      requesterName: user?.name ?? '',
      requesterDivision: user?.division ?? divisions[0] ?? '',
      customerServiceId: '',
      helpdeskTicketId: '',
      complexityWeight: '3',
    });

  const handleFiles = async (files: FileList) => {
    setUploading(true);
    try {
      const uploaded = await uploadFiles(Array.from(files));
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch {
      toast.error('Failed to upload attachments');
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      void handleFiles(files);
    }
  };

  const submit = async () => {
    if (!form.title.trim() || !form.description.trim()) {
      toast.error('Title and description are required');
      return;
    }
    if (requiresReference && !form.customerServiceId.trim() && !form.helpdeskTicketId.trim()) {
      toast.error('Provide at least one: Customer Service ID or Helpdesk Ticket ID');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ ticket: Ticket }>('/api/tickets', {
        ...form,
        complexityWeight: Number(form.complexityWeight),
        attachmentIds: attachments.map((a) => a.id),
      });
      toast.success(`Ticket created: ${res.ticket.ticketId}`);
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      reset();
      setAttachments([]);
      onOpenChange(false);
      onCreated?.(res.ticket);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const approvalHint = requiresApproval;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4" /> Create New Ticket
          </DialogTitle>
          <DialogDescription>Log a Helpdesk escalation or internal work item.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v as Category }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Priority</Label>
              <Select value={form.priority} onValueChange={(v) => setForm((f) => ({ ...f, priority: v as Priority }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="P1">P1 · Critical</SelectItem>
                  <SelectItem value="P2">P2 · High</SelectItem>
                  <SelectItem value="P3">P3 · Medium</SelectItem>
                  <SelectItem value="P4">P4 · Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Complexity Weight</Label>
              <Select value={form.complexityWeight} onValueChange={(v) => setForm((f) => ({ ...f, complexityWeight: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 · Low / Routine</SelectItem>
                  <SelectItem value="3">3 · Medium / Standard</SelectItem>
                  <SelectItem value="5">5 · High / Complex</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {requiresReference && (
            <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface p-2.5 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Customer Service ID</Label>
                <Input className="font-mono" value={form.customerServiceId} onChange={set('customerServiceId')} placeholder="Service ID number" />
              </div>
              <div className="grid gap-1.5">
                <Label>Helpdesk Ticket ID</Label>
                <Input className="font-mono" value={form.helpdeskTicketId} onChange={set('helpdeskTicketId')} placeholder="Helpdesk ticket number" />
              </div>
              <p className="col-span-full text-[10px] text-muted-foreground">
                At least one reference is required.
              </p>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label>Title *</Label>
            <Input value={form.title} onChange={set('title')} placeholder="BGP session down ke upstream AS7713" />
          </div>
          <div className="grid gap-1.5">
            <Label>Description *</Label>
            <Textarea value={form.description} onChange={set('description')} onPaste={handlePaste} placeholder="Impact, symptoms, initial steps, and expectations. (Paste a screenshot with Ctrl+V)" className="min-h-[70px]" />
          </div>

          <div
            className="rounded-md border border-dashed border-border bg-surface p-2.5"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
            }}
            onPaste={handlePaste}
          >
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Paperclip className="h-3.5 w-3.5" /> Attachments — drag &amp; drop, choose files, or paste a screenshot (Ctrl+V)
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.pcap,.cfg,.csv"
                onChange={(e) => {
                  if (e.target.files) void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <Button type="button" size="xs" variant="outline" className="ml-auto" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} Choose
              </Button>
            </div>
            {attachments.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {attachments.map((a) => (
                  <AttachmentPill key={a.id} attachment={a} onRemove={() => setAttachments((p) => p.filter((x) => x.id !== a.id))} />
                ))}
              </div>
            )}
          </div>

          {approvalHint && (
            <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Ticket {form.category} will be <span className="font-mono">PENDING_APPROVAL</span> and cannot
              be worked on before MANAGER approval.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={submitting || uploading}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create Ticket
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
