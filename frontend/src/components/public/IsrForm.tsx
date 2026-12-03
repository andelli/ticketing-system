import { useRef, useState } from 'react';
import { Loader2, Paperclip, Send, CheckCircle2, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AttachmentPill } from '@/components/AttachmentViewer';
import { uploadFiles } from '@/lib/api';
import { api } from '@/lib/api';
import type { Attachment } from '@/lib/types';

const DIVISIONS = [
  'Direktorat Operasional',
  'Direktorat Infrastruktur',
  'Direktorat Komersil',
  'Direktorat Technical',
];

interface IsrResult {
  ticketId: string;
  status: string;
  approvalStatus: string;
  title: string;
}

export function IsrForm({ onTrack }: { onTrack: (ticketId: string) => void }) {
  const [form, setForm] = useState({
    requesterName: '',
    requesterDivision: '',
    requesterEmail: '',
    priority: 'P3',
    title: '',
    description: '',
    serviceId: '',
  });
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<IsrResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setUploading(true);
    try {
      const uploaded = await uploadFiles(list, true);
      setAttachments((prev) => [...prev, ...uploaded]);
      toast.success(`${uploaded.length} lampiran diunggah`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal upload lampiran');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.requesterName || !form.requesterDivision || !form.requesterEmail || !form.title || !form.description) {
      toast.error('Lengkapi field wajib terlebih dahulu');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ ticket: IsrResult }>('/api/public/isr', {
        ...form,
        attachmentIds: attachments.map((a) => a.id),
      });
      setResult(res.ticket);
      setForm({ requesterName: '', requesterDivision: '', requesterEmail: '', priority: 'P3', title: '', description: '', serviceId: '' });
      setAttachments([]);
      toast.success('Permintaan ISR berhasil dikirim');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengirim permintaan');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="space-y-4 py-2 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
        <div>
          <div className="text-sm font-medium">Permintaan ISR terkirim</div>
          <div className="mt-1 text-xs text-muted-foreground">
            Tim IP Core akan meninjau dan menyetujui permintaan Anda.
          </div>
        </div>
        <div className="flex items-center justify-center gap-2">
          <code className="rounded border border-border bg-background px-3 py-2 font-mono text-sm text-primary">{result.ticketId}</code>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => {
              void navigator.clipboard.writeText(result.ticketId);
              toast.success('Ticket ID disalin');
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={() => setResult(null)}>Ajukan Lagi</Button>
          <Button onClick={() => onTrack(result.ticketId)}>Cek Status</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label>Nama Pemohon *</Label>
          <Input value={form.requesterName} onChange={set('requesterName')} placeholder="Nama lengkap" />
        </div>
        <div className="grid gap-1.5">
          <Label>Divisi / Departemen *</Label>
          <Select value={form.requesterDivision} onValueChange={(v) => setForm((f) => ({ ...f, requesterDivision: v }))}>
            <SelectTrigger><SelectValue placeholder="Pilih divisi" /></SelectTrigger>
            <SelectContent>
              {DIVISIONS.map((d) => (
                <SelectItem key={d} value={d}>{d}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label>Email / Kontak *</Label>
          <Input value={form.requesterEmail} onChange={set('requesterEmail')} placeholder="email@perusahaan.co.id" />
        </div>
        <div className="grid gap-1.5">
          <Label>Prioritas</Label>
          <Select value={form.priority} onValueChange={(v) => setForm((f) => ({ ...f, priority: v }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="P2">P2 · High</SelectItem>
              <SelectItem value="P3">P3 · Medium</SelectItem>
              <SelectItem value="P4">P4 · Low</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label>Judul Permintaan *</Label>
        <Input value={form.title} onChange={set('title')} placeholder="New BGP peering / penambahan IP prefix / VLAN provisioning" />
      </div>
      <div className="grid gap-1.5">
        <Label>Deskripsi *</Label>
        <Textarea value={form.description} onChange={set('description')} placeholder="Jelaskan kebutuhan teknis, tujuan, dan ekspektasi waktu." />
      </div>

      <div className="grid gap-1.5">
        <Label>Service ID / Work Order Number</Label>
        <Input
          className="font-mono"
          value={form.serviceId}
          onChange={set('serviceId')}
          placeholder="Masukkan Service ID / Work Order"
        />
        <p className="text-[10px] text-muted-foreground">
          Cukup satu referensi ini — tim IP Core akan melengkapi detail teknis saat peninjauan.
        </p>
      </div>

      <div
        className="rounded-md border border-dashed border-border bg-surface p-3"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
        }}
        onPaste={(e) => {
          if (e.clipboardData.files?.length) {
            e.preventDefault();
            void handleFiles(e.clipboardData.files);
          }
        }}
        tabIndex={0}
      >
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Paperclip className="h-3.5 w-3.5" />
          Lampiran — drag &amp; drop, pilih file, atau paste screenshot (Ctrl+V)
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.csv"
            onChange={(e) => {
              if (e.target.files) void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <Button type="button" size="xs" variant="outline" className="ml-auto" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} Pilih File
          </Button>
        </div>
        {attachments.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {attachments.map((a) => (
              <AttachmentPill key={a.id} attachment={a} onRemove={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))} />
            ))}
          </div>
        )}
      </div>

      <Button type="submit" className="w-full" disabled={submitting || uploading}>
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        Kirim Permintaan ISR
      </Button>
      <p className="text-[10px] text-muted-foreground">
        Permintaan akan masuk ke antrian approval Manager IP Core. Anda akan menerima Ticket ID untuk pelacakan.
      </p>
    </form>
  );
}
