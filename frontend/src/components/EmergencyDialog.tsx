import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Zap, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import type { Ticket } from '@/lib/types';

function localDateTimeInput() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EmergencyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    title: '',
    customerServiceId: '',
    helpdeskTicketId: '',
    startedAt: localDateTimeInput(),
    description: '',
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.title || (!form.customerServiceId.trim() && !form.helpdeskTicketId.trim())) {
      toast.error('Judul dan minimal salah satu referensi wajib diisi');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ ticket: Ticket }>('/api/tickets/emergency', {
        ...form,
        startedAt: new Date(form.startedAt).toISOString(),
      });
      toast.success(`P1 dibuat: ${res.ticket.ticketId}`);
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onOpenChange(false);
      setForm({ title: '', customerServiceId: '', helpdeskTicketId: '', startedAt: localDateTimeInput(), description: '' });
      navigate(`/workspace?ticket=${res.ticket.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat tiket darurat');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Zap className="h-4 w-4" /> Emergency Quick-Log P1
          </DialogTitle>
          <DialogDescription>
            Log insiden kritis dalam &lt;5 detik. Cukup isi data inti, detail RCA bisa dilengkapi kemudian.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Judul Insiden *</Label>
            <Input value={form.title} onChange={set('title')} placeholder="BGP session down ke upstream AS7713" autoFocus />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Customer Service ID</Label>
              <Input className="font-mono" value={form.customerServiceId} onChange={set('customerServiceId')} placeholder="Nomor Service ID" />
            </div>
            <div className="grid gap-1.5">
              <Label>Helpdesk Ticket ID</Label>
              <Input className="font-mono" value={form.helpdeskTicketId} onChange={set('helpdeskTicketId')} placeholder="Nomor tiket Helpdesk" />
            </div>
          </div>
          <p className="-mt-1 text-[10px] text-muted-foreground">Minimal salah satu referensi wajib diisi.</p>
          <div className="grid gap-1.5">
            <Label>Mulai Insiden</Label>
            <Input type="datetime-local" value={form.startedAt} onChange={set('startedAt')} />
          </div>
          <div className="grid gap-1.5">
            <Label>Catatan Singkat</Label>
            <Textarea value={form.description} onChange={set('description')} placeholder="Dampak, gejala awal, dsb. (opsional)" className="min-h-[60px]" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            Buat P1 Sekarang
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
