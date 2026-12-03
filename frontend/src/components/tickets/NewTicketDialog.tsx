import { useRef, useState } from 'react';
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
import type { Category, Priority, Ticket } from '@/lib/types';

interface NewTicketDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated?: (ticket: Ticket) => void;
}

export function NewTicketDialog({ open, onOpenChange, onCreated }: NewTicketDialogProps) {
  const { user } = useAuth();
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
    requesterDivision: user?.division ?? 'NOC IP Core',
    customerServiceId: '',
    helpdeskTicketId: '',
    complexityWeight: '3',
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const reset = () =>
    setForm({
      category: 'INC',
      priority: 'P3',
      title: '',
      description: '',
      requesterName: user?.name ?? '',
      requesterDivision: user?.division ?? 'NOC IP Core',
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
      toast.error('Gagal upload lampiran');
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
      toast.error('Judul dan deskripsi wajib diisi');
      return;
    }
    if (form.category === 'INC' && !form.customerServiceId.trim() && !form.helpdeskTicketId.trim()) {
      toast.error('Isi minimal salah satu: Customer Service ID atau Helpdesk Ticket ID');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ ticket: Ticket }>('/api/tickets', {
        ...form,
        complexityWeight: Number(form.complexityWeight),
        attachmentIds: attachments.map((a) => a.id),
      });
      toast.success(`Tiket dibuat: ${res.ticket.ticketId}`);
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      reset();
      setAttachments([]);
      onOpenChange(false);
      onCreated?.(res.ticket);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat tiket');
    } finally {
      setSubmitting(false);
    }
  };

  const approvalHint = form.category !== 'INC';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4" /> Buat Tiket Baru
          </DialogTitle>
          <DialogDescription>Log eskalasi Helpdesk (INC) atau pekerjaan internal (ISR/CRQ/ACT).</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Kategori</Label>
              <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v as Category }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="INC">INC · Incident (Helpdesk)</SelectItem>
                  <SelectItem value="ISR">ISR · Internal Service Request</SelectItem>
                  <SelectItem value="CRQ">CRQ · Change Request</SelectItem>
                  <SelectItem value="ACT">ACT · Proactive Work</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Prioritas</Label>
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

          {form.category === 'INC' && (
            <div className="grid grid-cols-1 gap-3 rounded-md border border-rose-200 bg-rose-50 p-2.5 dark:border-rose-500/30 dark:bg-rose-500/10 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Customer Service ID</Label>
                <Input className="font-mono" value={form.customerServiceId} onChange={set('customerServiceId')} placeholder="Nomor Service ID" />
              </div>
              <div className="grid gap-1.5">
                <Label>Helpdesk Ticket ID</Label>
                <Input className="font-mono" value={form.helpdeskTicketId} onChange={set('helpdeskTicketId')} placeholder="Nomor tiket Helpdesk" />
              </div>
              <p className="col-span-full text-[10px] text-muted-foreground">
                Minimal salah satu referensi wajib diisi.
              </p>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label>Judul *</Label>
            <Input value={form.title} onChange={set('title')} placeholder="BGP session down ke upstream AS7713" />
          </div>
          <div className="grid gap-1.5">
            <Label>Deskripsi *</Label>
            <Textarea value={form.description} onChange={set('description')} onPaste={handlePaste} placeholder="Dampak, gejala, langkah awal, dan ekspektasi. (Paste screenshot dengan Ctrl+V)" className="min-h-[70px]" />
          </div>

          <div className="grid gap-1.5">
            <Label>Requester</Label>
            <Input value={form.requesterName} onChange={set('requesterName')} />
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
              <Paperclip className="h-3.5 w-3.5" /> Lampiran — drag &amp; drop, pilih file, atau paste screenshot (Ctrl+V)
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
                {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} Pilih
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
              Tiket {form.category} akan berstatus <span className="font-mono">PENDING_APPROVAL</span> dan tidak dapat
              dikerjakan sebelum disetujui MANAGER.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button onClick={() => void submit()} disabled={submitting || uploading}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Buat Tiket
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
