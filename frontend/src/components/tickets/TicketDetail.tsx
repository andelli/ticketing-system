import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CircleDot,
  Clock,
  Copy,
  FileText,
  History,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Scale,
  ShieldAlert,
  Signal,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Composer, type ComposerSubmit } from '@/components/Composer';
import { AttachmentGrid } from '@/components/AttachmentViewer';
import {
  ApprovalBadge,
  CategoryBadge,
  LiveWorkTimer,
  PriorityBadge,
  SlaCountdown,
  StatusBadge,
} from '@/components/ticket-badges';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime, formatMinutes, formatRelative } from '@/lib/utils';
import type { Ticket, Worklog } from '@/lib/types';

const ROOT_CAUSES = ['Upstream', 'Internal Config', 'Hardware/Optic', 'Customer', 'Software Bug', 'Capacity', 'Lainnya'];

function MetaItem({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`truncate text-xs ${mono ? 'font-mono' : ''} ${value ? 'text-foreground' : 'text-muted-foreground/60'}`}>
        {value || '—'}
      </div>
    </div>
  );
}

function auditLabel(action: string) {
  const map: Record<string, string> = {
    TICKET_CREATED: 'Tiket dibuat',
    STATUS_IN_PROGRESS: 'Status → IN PROGRESS',
    STATUS_PENDING: 'Status → PENDING',
    STATUS_RESUMED: 'Pekerjaan dilanjutkan',
    STATUS_RESOLVED: 'Status → RESOLVED',
    STATUS_CLOSED: 'Status → CLOSED',
    STATUS_REOPENED: 'Tiket dibuka ulang',
    APPROVED: 'Disetujui Manager',
    REJECTED: 'Ditolak Manager',
    PENDING_APPROVAL: 'Menunggu approval',
    WEIGHT_OVERRIDDEN: 'Bobot di-override',
    ASSIGNEE_CHANGED: 'Assignee diubah',
    WORKLOG_ADDED: 'Worklog ditambahkan',
    SLA_BREACH_WARNING: 'Peringatan SLA',
    EMERGENCY_LOGGED: 'Emergency quick-log',
  };
  return map[action] ?? action;
}

export function TicketDetail({ ticketId, onBack }: { ticketId: string; onBack?: () => void }) {
  const { user } = useAuth();
  const isManager = user?.role === 'MANAGER';
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('activity');
  const [busy, setBusy] = useState<string | null>(null);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [weightOpen, setWeightOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState('');
  const [resolveForm, setResolveForm] = useState({ rcaSummary: '', actionTaken: '', rootCauseCategory: '', complexityWeight: '3' });
  const [weightForm, setWeightForm] = useState({ weight: '3', reason: '' });

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['ticket', ticketId],
    queryFn: () => api.get<{ ticket: Ticket }>(`/api/tickets/${ticketId}`),
    enabled: !!ticketId,
  });

  const ticket = data?.ticket;

  useEffect(() => {
    setTab('activity');
  }, [ticketId]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['ticket', ticketId] });
    queryClient.invalidateQueries({ queryKey: ['tickets'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const act = async (label: string, path: string, body?: unknown, successMsg?: string) => {
    setBusy(label);
    try {
      await api.post(`/api/tickets/${ticketId}${path}`, body);
      toast.success(successMsg ?? 'Berhasil');
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Aksi gagal');
      throw err;
    } finally {
      setBusy(null);
    }
  };

  const worklogSubmit = async (payload: ComposerSubmit) => {
    await api.post(`/api/tickets/${ticketId}/worklogs`, payload);
    toast.success('Update terkirim');
    refresh();
  };

  const openResolve = () => {
    if (!ticket) return;
    setResolveForm({
      rcaSummary: ticket.rcaSummary ?? '',
      actionTaken: ticket.actionTaken ?? '',
      rootCauseCategory: ticket.rootCauseCategory ?? '',
      complexityWeight: String(ticket.complexityWeight),
    });
    setResolveOpen(true);
  };

  const openWeight = () => {
    if (!ticket) return;
    setWeightForm({ weight: String(ticket.effectiveWeight), reason: ticket.weightOverrideReason ?? '' });
    setWeightOpen(true);
  };

  const groupedWorklogs = useMemo(() => ticket?.worklogs ?? [], [ticket]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat tiket…
      </div>
    );
  }
  if (isError || !ticket) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        <ShieldAlert className="h-6 w-6 text-red-500 dark:text-red-400" />
        {error instanceof Error ? error.message : 'Tiket tidak ditemukan'}
      </div>
    );
  }

  const canStart = ticket.status === 'OPEN' || ticket.status === 'REOPENED';
  const approvalOk = ticket.category === 'INC' || ticket.approvalStatus === 'APPROVED';
  const missingRca = (ticket.priority === 'P1' || ticket.priority === 'P2') && (!ticket.rcaSummary || !ticket.actionTaken);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="shrink-0 border-b border-border bg-surface px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <Button variant="ghost" size="iconSm" className="md:hidden" onClick={onBack} aria-label="Kembali">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <CategoryBadge category={ticket.category} />
          <PriorityBadge priority={ticket.priority} />
          <StatusBadge status={ticket.status} />
          <ApprovalBadge status={ticket.approvalStatus} />
          {ticket.reopenCount > 0 && <Badge variant="destructive">Reopen ×{ticket.reopenCount}</Badge>}
          <button
            className="ml-auto inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              void navigator.clipboard.writeText(ticket.ticketId);
              toast.success('Ticket ID disalin');
            }}
          >
            {ticket.ticketId} <Copy className="h-3 w-3" />
          </button>
        </div>
        <h1 className="mt-1.5 text-base font-semibold leading-snug">{ticket.title}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span>Requester: <span className="text-foreground">{ticket.requesterName}</span> · {ticket.requesterDivision ?? '-'}</span>
          <span>Dibuat {formatRelative(ticket.createdAt)}</span>
          <span>Assignee: <span className="text-foreground">{ticket.assignedTo?.name ?? 'Unassigned'}</span></span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canStart && (
            <Button
              size="sm"
              disabled={!approvalOk || busy === 'start'}
              title={!approvalOk ? 'Menunggu approval MANAGER' : 'Klaim & mulai kerjakan'}
              onClick={() => void act('start', '/start', undefined, 'Pekerjaan dimulai').catch(() => undefined)}
            >
              {busy === 'start' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Mulai Kerjakan
            </Button>
          )}
          {ticket.status === 'IN_PROGRESS' && (
            <Button size="sm" variant="warning" onClick={() => setPauseOpen(true)}>
              <Pause className="h-4 w-4" /> Pause (Menunggu Eksternal)
            </Button>
          )}
          {ticket.status === 'PENDING' && (
            <Button size="sm" variant="success" disabled={busy === 'resume'} onClick={() => void act('resume', '/resume', undefined, 'Pekerjaan dilanjutkan').catch(() => undefined)}>
              {busy === 'resume' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Lanjutkan
            </Button>
          )}
          {(ticket.status === 'IN_PROGRESS' || ticket.status === 'PENDING') && (
            <Button size="sm" variant="outline" onClick={openResolve}>
              <CheckCircle2 className="h-4 w-4" /> Selesaikan
            </Button>
          )}
          {ticket.status === 'RESOLVED' && (
            <Button size="sm" disabled={busy === 'close'} onClick={() => void act('close', '/close', undefined, 'Tiket ditutup').catch(() => undefined)}>
              {busy === 'close' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Tutup Tiket
            </Button>
          )}
          {(ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') && (
            <Button size="sm" variant="outline" disabled={busy === 'reopen'} onClick={() => void act('reopen', '/reopen', { reason: 'Reopen oleh staff' }, 'Tiket dibuka ulang').catch(() => undefined)}>
              <RotateCcw className="h-4 w-4" /> Buka Ulang
            </Button>
          )}
          {isManager && ticket.approvalStatus === 'PENDING_APPROVAL' && (
            <>
              <Button size="sm" variant="success" disabled={busy === 'approve'} onClick={() => void act('approve', '/approve', { decision: 'APPROVED' }, 'Tiket disetujui').catch(() => undefined)}>
                <Check className="h-4 w-4" /> Setujui
              </Button>
              <Button size="sm" variant="destructive" disabled={busy === 'reject'} onClick={() => void act('reject', '/approve', { decision: 'REJECTED' }, 'Tiket ditolak').catch(() => undefined)}>
                <X className="h-4 w-4" /> Tolak
              </Button>
            </>
          )}
          {isManager && (
            <Button size="sm" variant="outline" onClick={openWeight}>
              <Scale className="h-4 w-4" /> Bobot
            </Button>
          )}

          {missingRca && <Badge variant="warning" className="ml-auto">RCA belum lengkap</Badge>}
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface p-3">
            <SlaCountdown ticket={ticket} />
            <div className="grid flex-1 grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded border border-border bg-background px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Active Work</div>
                <LiveWorkTimer ticket={ticket} />
              </div>
              <div className="rounded border border-border bg-background px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">MTTA</div>
                <div className="font-mono text-sm">{formatMinutes(ticket.mttaSeconds ? ticket.mttaSeconds / 60 : null)}</div>
              </div>
              <div className="rounded border border-border bg-background px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Pending</div>
                <div className="font-mono text-sm">{formatMinutes(ticket.sla.pendingMinutes)}</div>
              </div>
              <div className="rounded border border-border bg-background px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Bobot</div>
                <div className="font-mono text-sm">
                  {ticket.effectiveWeight}
                  {ticket.weightOverriddenById && <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">*</span>}
                </div>
              </div>
            </div>
          </div>

          {(ticket.helpdeskTicketId || ticket.customerServiceId) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Referensi</span>
              {ticket.helpdeskTicketId && (
                <Badge variant="outline" className="font-mono text-[10px]">HD {ticket.helpdeskTicketId}</Badge>
              )}
              {ticket.customerServiceId && (
                <Badge variant="outline" className="font-mono text-[10px]">SVC {ticket.customerServiceId}</Badge>
              )}
              {ticket.ipPrefix && (
                <Badge variant="outline" className="font-mono text-[10px]">{ticket.ipPrefix}</Badge>
              )}
            </div>
          )}

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
              <TabsTrigger value="activity"><Signal className="mr-1 h-3 w-3" /> Aktivitas</TabsTrigger>
              <TabsTrigger value="detail"><FileText className="mr-1 h-3 w-3" /> Detail</TabsTrigger>
              <TabsTrigger value="audit"><History className="mr-1 h-3 w-3" /> Riwayat</TabsTrigger>
            </TabsList>

            <TabsContent value="activity" className="space-y-3">
              {groupedWorklogs.length === 0 && (
                <div className="rounded-md border border-border bg-surface p-4 text-center text-xs text-muted-foreground">
                  Belum ada worklog.
                </div>
              )}
              <div className="space-y-2">
                {groupedWorklogs.map((w) => (
                  <WorklogItem key={w.id} worklog={w} />
                ))}
              </div>
            </TabsContent>

            <TabsContent value="detail">
              <div className="space-y-3">
                <div className="rounded-md border border-border bg-surface p-3">
                  <div className="mb-2 text-[10px] uppercase tracking-wide text-muted-foreground">Info Teknis</div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    <MetaItem label="Helpdesk Ticket ID" value={ticket.helpdeskTicketId} mono />
                    <MetaItem label="Customer Service ID" value={ticket.customerServiceId} mono />
                    <MetaItem label="Circuit ID" value={ticket.circuitId} mono />
                    <MetaItem label="IP Prefix" value={ticket.ipPrefix} mono />
                    <MetaItem label="Channel" value={ticket.channel} />
                    <MetaItem label="Acknowledged" value={formatDateTime(ticket.acknowledgedAt)} />
                    <MetaItem label="Resolved" value={formatDateTime(ticket.resolvedAt)} />
                    <MetaItem label="Closed" value={formatDateTime(ticket.closedAt)} />
                    <MetaItem label="Auto-close" value={formatDateTime(ticket.autoCloseAt)} />
                  </div>
                </div>
                <div className="rounded-md border border-border bg-surface p-3">
                  <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Deskripsi</div>
                  <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-md border border-border bg-surface p-3">
                    <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Root Cause Category</div>
                    <div className="text-sm">{ticket.rootCauseCategory ?? '—'}</div>
                    <Separator className="my-2" />
                    <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">RCA Summary</div>
                    <p className="whitespace-pre-wrap text-sm">{ticket.rcaSummary ?? 'Belum diisi'}</p>
                  </div>
                  <div className="rounded-md border border-border bg-surface p-3">
                    <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Action Taken</div>
                    <p className="whitespace-pre-wrap text-sm">{ticket.actionTaken ?? 'Belum diisi'}</p>
                    <Separator className="my-2" />
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <MetaItem label="Complexity" value={String(ticket.complexityWeight)} mono />
                      <MetaItem label="Final Weight" value={String(ticket.finalWeight ?? ticket.effectiveWeight)} mono />
                      <MetaItem label="Weight Override" value={ticket.weightOverriddenBy?.name ?? '—'} />
                      <MetaItem label="Reopen Count" value={String(ticket.reopenCount)} mono />
                    </div>
                    {ticket.weightOverrideReason && (
                      <div className="mt-2 rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                        Override: {ticket.weightOverrideReason}
                      </div>
                    )}
                  </div>
                </div>
                {ticket.attachments && ticket.attachments.length > 0 && (
                  <div className="rounded-md border border-border bg-surface p-3">
                    <div className="mb-2 text-[10px] uppercase tracking-wide text-muted-foreground">Lampiran Tiket</div>
                    <AttachmentGrid attachments={ticket.attachments} />
                  </div>
                )}
                <div className="rounded-md border border-border bg-surface p-3">
                  <div className="mb-2 flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                    <Clock className="h-3 w-3" /> Riwayat Pending
                  </div>
                  {(!ticket.pendingLogs || ticket.pendingLogs.length === 0) ? (
                    <div className="py-2 text-center text-xs text-muted-foreground">Tidak ada riwayat pending.</div>
                  ) : (
                    <div className="space-y-2">
                      {ticket.pendingLogs.map((p) => (
                        <div key={p.id} className="rounded border border-border bg-background p-2.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium">{p.reason}</span>
                            <Badge variant={p.endedAt ? 'muted' : 'warning'}>{p.endedAt ? 'Selesai' : 'Berjalan'}</Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
                            <span>Mulai: {formatDateTime(p.startedAt)}</span>
                            {p.endedAt && <span>Selesai: {formatDateTime(p.endedAt)}</span>}
                            {p.durationSeconds != null && <span className="font-mono">Durasi: {formatMinutes(p.durationSeconds / 60)}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="audit">
              <div className="space-y-0">
                {(ticket.auditLogs ?? []).map((log, idx, arr) => (
                  <div key={log.id} className="relative flex gap-3 pb-3">
                    {idx < arr.length - 1 && <div className="absolute left-[5px] top-4 h-full w-px bg-border" />}
                    <CircleDot className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium">{auditLabel(log.action)}</span>
                        {log.field && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {log.oldValue ?? '—'} → {log.newValue ?? '—'}
                          </span>
                        )}
                        <span className="ml-auto font-mono text-[10px] text-muted-foreground">{formatDateTime(log.createdAt)}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">oleh {log.userName}</div>
                      {typeof log.metadata?.reason === 'string' && (
                        <div className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300">“{log.metadata.reason}”</div>
                      )}
                    </div>
                  </div>
                ))}
                {(!ticket.auditLogs || ticket.auditLogs.length === 0) && (
                  <div className="text-xs text-muted-foreground">Belum ada audit trail.</div>
                )}
              </div>
            </TabsContent>
          </Tabs>

          <div className="pb-2">
            <Composer onSubmit={worklogSubmit} allowPublicToggle publicDefault={ticket.isExternalRequest} />
          </div>
        </div>
      </ScrollArea>

      <Dialog open={pauseOpen} onOpenChange={setPauseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Pause className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Pause Tiket</DialogTitle>
            <DialogDescription>Stopwatch kerja aktif akan berhenti. Pending time dihitung terpisah.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label>Alasan Pending *</Label>
            <Textarea
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
              placeholder="Menunggu vendor optic / upstream provider / tim fiber lapangan / maintenance window"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPauseOpen(false)}>Batal</Button>
            <Button
              variant="warning"
              disabled={!pauseReason.trim() || busy === 'pause'}
              onClick={async () => {
                try {
                  await act('pause', '/pause', { reason: pauseReason }, 'Tiket dipause');
                  setPauseOpen(false);
                  setPauseReason('');
                } catch {
                  /* handled */
                }
              }}
            >
              {busy === 'pause' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />} Pause
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resolveOpen} onOpenChange={setResolveOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Resolve Tiket</DialogTitle>
            <DialogDescription>
              {ticket.priority === 'P1' || ticket.priority === 'P2'
                ? 'Tiket P1/P2 wajib mengisi RCA Summary dan Action Taken.'
                : 'Lengkapi dokumentasi teknis sebelum resolve.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Root Cause Category</Label>
              <Select value={resolveForm.rootCauseCategory} onValueChange={(v) => setResolveForm((f) => ({ ...f, rootCauseCategory: v }))}>
                <SelectTrigger><SelectValue placeholder="Pilih kategori" /></SelectTrigger>
                <SelectContent>
                  {ROOT_CAUSES.map((r) => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>RCA Summary {ticket.priority === 'P1' || ticket.priority === 'P2' ? '*' : ''}</Label>
              <Textarea value={resolveForm.rcaSummary} onChange={(e) => setResolveForm((f) => ({ ...f, rcaSummary: e.target.value }))} placeholder="Akar masalah teknis…" />
            </div>
            <div className="grid gap-1.5">
              <Label>Action Taken {ticket.priority === 'P1' || ticket.priority === 'P2' ? '*' : ''}</Label>
              <Textarea value={resolveForm.actionTaken} onChange={(e) => setResolveForm((f) => ({ ...f, actionTaken: e.target.value }))} placeholder="Langkah perbaikan yang dilakukan…" />
            </div>
            <div className="grid gap-1.5">
              <Label>Complexity Weight</Label>
              <Select value={resolveForm.complexityWeight} onValueChange={(v) => setResolveForm((f) => ({ ...f, complexityWeight: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 · Low / Routine</SelectItem>
                  <SelectItem value="3">3 · Medium / Standard</SelectItem>
                  <SelectItem value="5">5 · High / Complex</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResolveOpen(false)}>Batal</Button>
            <Button
              disabled={busy === 'resolve' || ((ticket.priority === 'P1' || ticket.priority === 'P2') && (!resolveForm.rcaSummary.trim() || !resolveForm.actionTaken.trim()))}
              onClick={async () => {
                try {
                  await act('resolve', '/resolve', { ...resolveForm, complexityWeight: Number(resolveForm.complexityWeight) }, 'Tiket di-resolve');
                  setResolveOpen(false);
                } catch {
                  /* handled */
                }
              }}
            >
              {busy === 'resolve' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Resolve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={weightOpen} onOpenChange={setWeightOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Scale className="h-4 w-4 text-violet-600 dark:text-violet-400" /> Override Bobot Tiket</DialogTitle>
            <DialogDescription>Menimpa complexity weight untuk perhitungan KPI ({ticket.ticketId}).</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Bobot Final</Label>
              <Select value={weightForm.weight} onValueChange={(v) => setWeightForm((f) => ({ ...f, weight: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 · Low / Routine</SelectItem>
                  <SelectItem value="3">3 · Medium / Standard</SelectItem>
                  <SelectItem value="5">5 · High / Complex</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Alasan</Label>
              <Textarea value={weightForm.reason} onChange={(e) => setWeightForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Dasar koreksi bobot…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWeightOpen(false)}>Batal</Button>
            <Button
              disabled={busy === 'weight'}
              onClick={async () => {
                try {
                  await act('weight', '/weight', { weight: Number(weightForm.weight), reason: weightForm.reason }, 'Bobot diperbarui');
                  setWeightOpen(false);
                } catch {
                  /* handled */
                }
              }}
            >
              {busy === 'weight' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scale className="h-4 w-4" />} Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WorklogItem({ worklog }: { worklog: Worklog }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3">
      <div className="mb-1 flex items-center gap-2 text-[11px]">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[9px] font-semibold text-primary">
          {worklog.authorName.slice(0, 1).toUpperCase()}
        </span>
        <span className="font-medium">{worklog.authorName}</span>
        <Badge variant={worklog.isPublicUpdate ? 'info' : 'muted'} className="text-[9px]">
          {worklog.isPublicUpdate ? 'Publik' : 'Internal'}
        </Badge>
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">{formatDateTime(worklog.createdAt)}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{worklog.body}</p>
      {worklog.attachments.length > 0 && <AttachmentGrid attachments={worklog.attachments} className="mt-2" />}
    </div>
  );
}
