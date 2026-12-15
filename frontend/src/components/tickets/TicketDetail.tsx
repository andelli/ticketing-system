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
  Pencil,
  PanelRightClose,
  Play,
  RotateCcw,
  Scale,
  ShieldAlert,
  Signal,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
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
import { useCategories } from '@/hooks/useCategories';
import { formatDateTime, formatMinutes, formatRelative, workerNames } from '@/lib/utils';
import type { Ticket, Worklog } from '@/lib/types';

const ROOT_CAUSES = ['Upstream', 'Internal Config', 'Hardware/Optic', 'Customer', 'Software Bug', 'Capacity', 'Other'];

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
    TICKET_CREATED: 'Ticket created',
    STATUS_IN_PROGRESS: 'Status → IN PROGRESS',
    STATUS_PENDING: 'Status → PENDING',
    STATUS_RESUMED: 'Work resumed',
    STATUS_RESOLVED: 'Status → RESOLVED',
    STATUS_CLOSED: 'Status → CLOSED',
    STATUS_REOPENED: 'Ticket reopened',
    APPROVED: 'Approved by Manager',
    REJECTED: 'Rejected by Manager',
    PENDING_APPROVAL: 'Pending approval',
    WEIGHT_OVERRIDDEN: 'Weight overridden',
    WORKERS_CHANGED: 'In Progress By updated',
    TICKET_DETAILS_UPDATED: 'Ticket details updated',
    ASSIGNEE_CHANGED: 'Assignee changed (legacy)',
    WORKLOG_ADDED: 'Worklog added',
    SLA_BREACH_WARNING: 'SLA warning',
    EMERGENCY_LOGGED: 'Emergency quick-log',
  };
  return map[action] ?? action;
}

export function TicketDetail({
  ticketId,
  onBack,
  onCollapse,
}: {
  ticketId: string;
  onBack?: () => void;
  onCollapse?: () => void;
}) {
  const { user } = useAuth();
  const isManager = user?.role === 'MANAGER';
  const { data: categoryData } = useCategories();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('activity');
  const [busy, setBusy] = useState<string | null>(null);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [weightOpen, setWeightOpen] = useState(false);
  const [workersOpen, setWorkersOpen] = useState(false);
  const [workerSelection, setWorkerSelection] = useState<string[]>([]);
  const [savingWorkers, setSavingWorkers] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsForm, setDetailsForm] = useState({ priority: 'P3', customerServiceId: '', workOrderNumber: '' });
  const [savingDetails, setSavingDetails] = useState(false);
  const [pauseReason, setPauseReason] = useState('');
  const [resolveForm, setResolveForm] = useState({ rcaSummary: '', actionTaken: '', rootCauseCategory: '', complexityWeight: '3' });
  const [weightForm, setWeightForm] = useState({ weight: '3', reason: '' });

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['ticket', ticketId],
    queryFn: () => api.get<{ ticket: Ticket }>(`/api/tickets/${ticketId}`),
    enabled: !!ticketId,
  });

  const { data: staffData } = useQuery({
    queryKey: ['staff'],
    queryFn: () => api.get<{ staff: { id: string; name: string; role: string; division: string | null }[] }>('/api/auth/staff'),
    enabled: workersOpen,
  });

  const ticket = data?.ticket;

  useEffect(() => {
    setTab('activity');
  }, [ticketId]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['ticket', ticketId] });
    queryClient.invalidateQueries({ queryKey: ['tickets'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
  };

  const act = async (label: string, path: string, body?: unknown, successMsg?: string) => {
    setBusy(label);
    try {
      await api.post(`/api/tickets/${ticketId}${path}`, body);
      toast.success(successMsg ?? 'Success');
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
      throw err;
    } finally {
      setBusy(null);
    }
  };

  const worklogSubmit = async (payload: ComposerSubmit) => {
    await api.post(`/api/tickets/${ticketId}/worklogs`, payload);
    toast.success('Update sent');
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

  const openWorkers = () => {
    if (!ticket) return;
    setWorkerSelection((ticket.workers ?? []).map((w) => w.userId));
    setWorkersOpen(true);
  };

  const toggleWorker = (userId: string) => {
    setWorkerSelection((ids) => (ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId]));
  };

  const saveWorkers = async () => {
    setSavingWorkers(true);
    try {
      await api.put(`/api/tickets/${ticketId}/workers`, { userIds: workerSelection });
      toast.success('In Progress By updated');
      refresh();
      setWorkersOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update workers');
    } finally {
      setSavingWorkers(false);
    }
  };

  const openDetails = () => {
    if (!ticket) return;
    setDetailsForm({
      priority: ticket.priority,
      customerServiceId: ticket.customerServiceId ?? '',
      workOrderNumber: ticket.workOrderNumber ?? '',
    });
    setDetailsOpen(true);
  };

  const saveDetails = async () => {
    setSavingDetails(true);
    try {
      await api.patch(`/api/tickets/${ticketId}/details`, {
        priority: detailsForm.priority,
        customerServiceId: detailsForm.customerServiceId.trim() || null,
        workOrderNumber: detailsForm.workOrderNumber.trim() || null,
      });
      toast.success('Ticket details updated');
      refresh();
      setDetailsOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update ticket details');
    } finally {
      setSavingDetails(false);
    }
  };

  const groupedWorklogs = useMemo(() => ticket?.worklogs ?? [], [ticket]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading ticket…
      </div>
    );
  }
  if (isError || !ticket) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        <ShieldAlert className="h-6 w-6 text-red-500 dark:text-red-400" />
        {error instanceof Error ? error.message : 'Ticket not found'}
      </div>
    );
  }

  const canStart = ticket.status === 'OPEN' || ticket.status === 'REOPENED';
  const categoryConfig = categoryData?.categories.find((c) => c.code === ticket.category);
  const approvalOk = categoryConfig
    ? !categoryConfig.requiresApproval || ticket.approvalStatus === 'APPROVED'
    : ticket.approvalStatus === 'APPROVED';
  const missingRca = (ticket.priority === 'P1' || ticket.priority === 'P2') && (!ticket.rcaSummary || !ticket.actionTaken);
  const missingIsrReference =
    ticket.category === 'ISR' &&
    ticket.isExternalRequest &&
    !detailsForm.customerServiceId.trim() &&
    !detailsForm.workOrderNumber.trim();

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="shrink-0 border-b border-border bg-surface px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <Button variant="ghost" size="iconSm" className="md:hidden" onClick={onBack} aria-label="Back">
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
              toast.success('Ticket ID copied');
            }}
          >
            {ticket.ticketId} <Copy className="h-3 w-3" />
          </button>
          {onCollapse && (
            <Button
              variant="ghost"
              size="iconSm"
              onClick={onCollapse}
              title="Hide detail"
              aria-label="Hide detail"
            >
              <PanelRightClose className="h-4 w-4" />
            </Button>
          )}
        </div>
        <h1 className="mt-1.5 text-base font-semibold leading-snug">{ticket.title}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span>
            {ticket.isExternalRequest ? 'Requester' : 'Created by'}:{' '}
            <span className="text-foreground">
              {ticket.isExternalRequest
                ? ticket.requesterName
                : ticket.createdBy?.name ?? ticket.requesterName}
            </span>
            {(ticket.isExternalRequest ? ticket.requesterDivision : ticket.createdBy?.division) && (
              <> · {ticket.isExternalRequest ? ticket.requesterDivision : ticket.createdBy?.division}</>
            )}
          </span>
          <span>Opened {formatRelative(ticket.createdAt)}</span>
          <span className="inline-flex items-center gap-1">
            In Progress By:
            <span className="text-foreground">{workerNames(ticket.workers)}</span>
            <button
              type="button"
              onClick={openWorkers}
              className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
              title="Edit In Progress By"
            >
              <Users className="h-3 w-3" /> Edit
            </button>
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canStart && (
            <Button
              size="sm"
              disabled={!approvalOk || busy === 'start'}
              title={!approvalOk ? 'Awaiting MANAGER approval' : 'Claim & start work'}
              onClick={() => void act('start', '/start', undefined, 'Work started').catch(() => undefined)}
            >
              {busy === 'start' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Start Work
            </Button>
          )}
          {ticket.status === 'IN_PROGRESS' && (
            <Button size="sm" variant="warning" onClick={() => setPauseOpen(true)}>
              <Pause className="h-4 w-4" /> Pause (Waiting External)
            </Button>
          )}
          {ticket.status === 'PENDING' && (
            <Button size="sm" variant="success" disabled={busy === 'resume'} onClick={() => void act('resume', '/resume', undefined, 'Work resumed').catch(() => undefined)}>
              {busy === 'resume' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Resume
            </Button>
          )}
          {(ticket.status === 'IN_PROGRESS' || ticket.status === 'PENDING') && (
            <Button size="sm" variant="outline" onClick={openResolve}>
              <CheckCircle2 className="h-4 w-4" /> Resolve
            </Button>
          )}
          {ticket.status === 'RESOLVED' && (
            <Button size="sm" disabled={busy === 'close'} onClick={() => void act('close', '/close', undefined, 'Ticket closed').catch(() => undefined)}>
              {busy === 'close' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Close Ticket
            </Button>
          )}
          {(ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') && ticket.approvalStatus !== 'REJECTED' && (
            <Button size="sm" variant="outline" disabled={busy === 'reopen'} onClick={() => void act('reopen', '/reopen', { reason: 'Reopened by staff' }, 'Ticket reopened').catch(() => undefined)}>
              <RotateCcw className="h-4 w-4" /> Reopen
            </Button>
          )}
          {isManager && ticket.approvalStatus === 'PENDING_APPROVAL' && (
            <>
              <Button size="sm" variant="success" disabled={busy === 'approve'} onClick={() => void act('approve', '/approve', { decision: 'APPROVED' }, 'Ticket approved').catch(() => undefined)}>
                <Check className="h-4 w-4" /> Approve
              </Button>
              <Button size="sm" variant="destructive" disabled={busy === 'reject'} onClick={() => void act('reject', '/approve', { decision: 'REJECTED' }, 'Ticket rejected').catch(() => undefined)}>
                <X className="h-4 w-4" /> Reject
              </Button>
            </>
          )}
          {isManager && (
            <>
              <Button size="sm" variant="outline" onClick={openDetails}>
                <Pencil className="h-4 w-4" /> Details
              </Button>
              <Button size="sm" variant="outline" onClick={openWeight}>
                <Scale className="h-4 w-4" /> Weight
              </Button>
            </>
          )}

          {missingRca && <Badge variant="warning" className="ml-auto">RCA incomplete</Badge>}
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
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Weight</div>
                <div className="font-mono text-sm">
                  {ticket.effectiveWeight}
                  {ticket.weightOverriddenById && <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">*</span>}
                </div>
              </div>
            </div>
          </div>

          {(ticket.helpdeskTicketId || ticket.customerServiceId || ticket.workOrderNumber) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Reference</span>
              {ticket.helpdeskTicketId && (
                <Badge variant="outline" className="font-mono text-[10px]">HD {ticket.helpdeskTicketId}</Badge>
              )}
              {ticket.customerServiceId && (
                <Badge variant="outline" className="font-mono text-[10px]">SVC {ticket.customerServiceId}</Badge>
              )}
              {ticket.workOrderNumber && (
                <Badge variant="outline" className="font-mono text-[10px]">WO {ticket.workOrderNumber}</Badge>
              )}
            </div>
          )}

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
              <TabsTrigger value="activity"><Signal className="mr-1 h-3 w-3" /> Activity</TabsTrigger>
              <TabsTrigger value="detail"><FileText className="mr-1 h-3 w-3" /> Details</TabsTrigger>
              <TabsTrigger value="audit"><History className="mr-1 h-3 w-3" /> History</TabsTrigger>
            </TabsList>

            <TabsContent value="activity" className="space-y-3">
              {groupedWorklogs.length === 0 && (
                <div className="rounded-md border border-border bg-surface p-4 text-center text-xs text-muted-foreground">
                  No worklogs yet.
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
                  <div className="mb-2 text-[10px] uppercase tracking-wide text-muted-foreground">Technical Info</div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    <MetaItem label="Helpdesk Ticket ID" value={ticket.helpdeskTicketId} mono />
                    <MetaItem label="Customer Service ID" value={ticket.customerServiceId} mono />
                    <MetaItem label="Work Order Number" value={ticket.workOrderNumber} mono />
                    <MetaItem label="Circuit ID" value={ticket.circuitId} mono />
                    <MetaItem label="Channel" value={ticket.channel} />
                    <MetaItem label="Acknowledged" value={formatDateTime(ticket.acknowledgedAt)} />
                    <MetaItem label="Resolved" value={formatDateTime(ticket.resolvedAt)} />
                    <MetaItem label="Closed" value={formatDateTime(ticket.closedAt)} />
                    <MetaItem label="Auto-close" value={formatDateTime(ticket.autoCloseAt)} />
                  </div>
                </div>
                <div className="rounded-md border border-border bg-surface p-3">
                  <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Description</div>
                  <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-md border border-border bg-surface p-3">
                    <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Root Cause Category</div>
                    <div className="text-sm">{ticket.rootCauseCategory ?? '—'}</div>
                    <Separator className="my-2" />
                    <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">RCA Summary</div>
                    <p className="whitespace-pre-wrap text-sm">{ticket.rcaSummary ?? 'Not provided'}</p>
                  </div>
                  <div className="rounded-md border border-border bg-surface p-3">
                    <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">Action Taken</div>
                    <p className="whitespace-pre-wrap text-sm">{ticket.actionTaken ?? 'Not provided'}</p>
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
                    <div className="mb-2 text-[10px] uppercase tracking-wide text-muted-foreground">Ticket Attachments</div>
                    <AttachmentGrid attachments={ticket.attachments} />
                  </div>
                )}
                <div className="rounded-md border border-border bg-surface p-3">
                  <div className="mb-2 flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                    <Clock className="h-3 w-3" /> Pending History
                  </div>
                  {(!ticket.pendingLogs || ticket.pendingLogs.length === 0) ? (
                    <div className="py-2 text-center text-xs text-muted-foreground">No pending history.</div>
                  ) : (
                    <div className="space-y-2">
                      {ticket.pendingLogs.map((p) => (
                        <div key={p.id} className="rounded border border-border bg-background p-2.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium">{p.reason}</span>
                            <Badge variant={p.endedAt ? 'muted' : 'warning'}>{p.endedAt ? 'Ended' : 'Ongoing'}</Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
                            <span>Started: {formatDateTime(p.startedAt)}</span>
                            {p.endedAt && <span>Ended: {formatDateTime(p.endedAt)}</span>}
                            {p.durationSeconds != null && <span className="font-mono">Duration: {formatMinutes(p.durationSeconds / 60)}</span>}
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
                      <div className="text-[11px] text-muted-foreground">by {log.userName}</div>
                      {typeof log.metadata?.reason === 'string' && (
                        <div className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300">“{log.metadata.reason}”</div>
                      )}
                    </div>
                  </div>
                ))}
                {(!ticket.auditLogs || ticket.auditLogs.length === 0) && (
                  <div className="text-xs text-muted-foreground">No audit trail yet.</div>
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
            <DialogTitle className="flex items-center gap-2"><Pause className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Pause Ticket</DialogTitle>
            <DialogDescription>The active work stopwatch will stop. Pending time is tracked separately.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label>Pending Reason *</Label>
            <Textarea
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
              placeholder="Waiting for optic vendor / upstream provider / field fiber team / maintenance window"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPauseOpen(false)}>Cancel</Button>
            <Button
              variant="warning"
              disabled={!pauseReason.trim() || busy === 'pause'}
              onClick={async () => {
                try {
                  await act('pause', '/pause', { reason: pauseReason }, 'Ticket paused');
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
            <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Resolve Ticket</DialogTitle>
            <DialogDescription>
              {ticket.priority === 'P1' || ticket.priority === 'P2'
                ? 'P1/P2 tickets require an RCA Summary and Action Taken.'
                : 'Complete the technical documentation before resolving.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Root Cause Category</Label>
              <Select value={resolveForm.rootCauseCategory} onValueChange={(v) => setResolveForm((f) => ({ ...f, rootCauseCategory: v }))}>
                <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent>
                  {ROOT_CAUSES.map((r) => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>RCA Summary {ticket.priority === 'P1' || ticket.priority === 'P2' ? '*' : ''}</Label>
              <Textarea value={resolveForm.rcaSummary} onChange={(e) => setResolveForm((f) => ({ ...f, rcaSummary: e.target.value }))} placeholder="Technical root cause…" />
            </div>
            <div className="grid gap-1.5">
              <Label>Action Taken {ticket.priority === 'P1' || ticket.priority === 'P2' ? '*' : ''}</Label>
              <Textarea value={resolveForm.actionTaken} onChange={(e) => setResolveForm((f) => ({ ...f, actionTaken: e.target.value }))} placeholder="Remediation steps taken…" />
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
            <Button variant="outline" onClick={() => setResolveOpen(false)}>Cancel</Button>
            <Button
              disabled={busy === 'resolve' || ((ticket.priority === 'P1' || ticket.priority === 'P2') && (!resolveForm.rcaSummary.trim() || !resolveForm.actionTaken.trim()))}
              onClick={async () => {
                try {
                  await act('resolve', '/resolve', { ...resolveForm, complexityWeight: Number(resolveForm.complexityWeight) }, 'Ticket resolved');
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
            <DialogTitle className="flex items-center gap-2"><Scale className="h-4 w-4 text-violet-600 dark:text-violet-400" /> Override Ticket Weight</DialogTitle>
            <DialogDescription>Override the complexity weight used for KPI calculation ({ticket.ticketId}).</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Final Weight</Label>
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
              <Label>Reason</Label>
              <Textarea value={weightForm.reason} onChange={(e) => setWeightForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Basis for the weight adjustment…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWeightOpen(false)}>Cancel</Button>
            <Button
              disabled={busy === 'weight'}
              onClick={async () => {
                try {
                  await act('weight', '/weight', { weight: Number(weightForm.weight), reason: weightForm.reason }, 'Weight updated');
                  setWeightOpen(false);
                } catch {
                  /* handled */
                }
              }}
            >
              {busy === 'weight' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scale className="h-4 w-4" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-primary" /> Edit Ticket Details
            </DialogTitle>
            <DialogDescription>
              Update priority and external references after confirming with the requester.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Priority</Label>
              <Select
                value={detailsForm.priority}
                onValueChange={(v) => setDetailsForm((f) => ({ ...f, priority: v }))}
              >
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
              <Label>Service ID</Label>
              <Input
                className="font-mono"
                value={detailsForm.customerServiceId}
                onChange={(e) => setDetailsForm((f) => ({ ...f, customerServiceId: e.target.value }))}
                placeholder="Service ID"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Work Order Number</Label>
              <Input
                className="font-mono"
                value={detailsForm.workOrderNumber}
                onChange={(e) => setDetailsForm((f) => ({ ...f, workOrderNumber: e.target.value }))}
                placeholder="Work Order number"
              />
            </div>
            {ticket.category === 'ISR' && ticket.isExternalRequest && (
              <p className="text-[10px] text-muted-foreground">At least one reference is required.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailsOpen(false)}>Cancel</Button>
            <Button onClick={() => void saveDetails()} disabled={savingDetails || missingIsrReference}>
              {savingDetails ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={workersOpen} onOpenChange={setWorkersOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" /> In Progress By
            </DialogTitle>
            <DialogDescription>
              Select one or more staff working on this ticket. Anyone can update this list.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[360px] space-y-1 overflow-y-auto pr-1">
            {!staffData ? (
              <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading staff…
              </div>
            ) : (
              staffData.staff.map((s) => (
                <label
                  key={s.id}
                  className="flex cursor-pointer items-center gap-2 rounded border border-border bg-surface px-2.5 py-2 text-sm hover:bg-muted/60"
                >
                  <input
                    type="checkbox"
                    checked={workerSelection.includes(s.id)}
                    onChange={() => toggleWorker(s.id)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span className="font-medium">{s.name}</span>
                  <span className="ml-auto text-[10px] uppercase tracking-wide text-muted-foreground">
                    {s.role}
                    {s.division ? ` · ${s.division}` : ''}
                  </span>
                </label>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWorkersOpen(false)}>Cancel</Button>
            <Button onClick={() => void saveWorkers()} disabled={savingWorkers}>
              {savingWorkers ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save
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
          {worklog.isPublicUpdate ? 'Public' : 'Internal'}
        </Badge>
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">{formatDateTime(worklog.createdAt)}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{worklog.body}</p>
      {worklog.attachments.length > 0 && <AttachmentGrid attachments={worklog.attachments} className="mt-2" />}
    </div>
  );
}
