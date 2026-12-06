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
    title: '',
    description: '',
    serviceId: '',
    workOrderNumber: '',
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
      toast.success(`${uploaded.length} attachment(s) uploaded`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload attachments');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.requesterName || !form.requesterDivision || !form.requesterEmail || !form.title || !form.description) {
      toast.error('Please complete all required fields');
      return;
    }
    if (!form.serviceId.trim() && !form.workOrderNumber.trim()) {
      toast.error('Provide at least one: Service ID or Work Order Number');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ ticket: IsrResult }>('/api/public/isr', {
        ...form,
        attachmentIds: attachments.map((a) => a.id),
      });
      setResult(res.ticket);
      setForm({ requesterName: '', requesterDivision: '', requesterEmail: '', title: '', description: '', serviceId: '', workOrderNumber: '' });
      setAttachments([]);
      toast.success('ISR request submitted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit request');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="space-y-4 py-2 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
        <div>
          <div className="text-sm font-medium">ISR request submitted</div>
          <div className="mt-1 text-xs text-muted-foreground">
            The IP Core team will review and approve your request.
          </div>
        </div>
        <div className="flex items-center justify-center gap-2">
          <code className="rounded border border-border bg-background px-3 py-2 font-mono text-sm text-primary">{result.ticketId}</code>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => {
              void navigator.clipboard.writeText(result.ticketId);
              toast.success('Ticket ID copied');
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={() => setResult(null)}>Submit Another</Button>
          <Button onClick={() => onTrack(result.ticketId)}>Track Status</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label>Requester Name *</Label>
          <Input value={form.requesterName} onChange={set('requesterName')} placeholder="Full name" />
        </div>
        <div className="grid gap-1.5">
          <Label>Division / Department *</Label>
          <Select value={form.requesterDivision} onValueChange={(v) => setForm((f) => ({ ...f, requesterDivision: v }))}>
            <SelectTrigger><SelectValue placeholder="Select division" /></SelectTrigger>
            <SelectContent>
              {DIVISIONS.map((d) => (
                <SelectItem key={d} value={d}>{d}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label>Email / Contact *</Label>
        <Input value={form.requesterEmail} onChange={set('requesterEmail')} placeholder="email@company.com" />
        <p className="text-[10px] text-muted-foreground">
          Priority is determined by the IP Core team during review.
        </p>
      </div>

      <div className="grid gap-1.5">
        <Label>Request Title *</Label>
        <Input value={form.title} onChange={set('title')} placeholder="New BGP peering / IP prefix addition / VLAN provisioning" />
      </div>
      <div className="grid gap-1.5">
        <Label>Description *</Label>
        <Textarea value={form.description} onChange={set('description')} placeholder="Describe the technical need, goal, and expected timeline." />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label>Service ID</Label>
          <Input
            className="font-mono"
            value={form.serviceId}
            onChange={set('serviceId')}
            placeholder="Service ID"
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Work Order Number</Label>
          <Input
            className="font-mono"
            value={form.workOrderNumber}
            onChange={set('workOrderNumber')}
            placeholder="Work Order number"
          />
        </div>
        <p className="text-[10px] text-muted-foreground sm:col-span-2">
          At least one is required. The IP Core team can confirm and complete these references during review.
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
          Attachment — drag &amp; drop, choose a file, or paste a screenshot (Ctrl+V)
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
            {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} Choose File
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
        Submit ISR Request
      </Button>
      <p className="text-[10px] text-muted-foreground">
        The request will enter the IP Core Manager approval queue. You will receive a Ticket ID for tracking.
      </p>
    </form>
  );
}
