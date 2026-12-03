import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn, formatSeconds } from '@/lib/utils';
import type { ApprovalStatus, Category, Priority, Ticket, TicketStatus } from '@/lib/types';

export function useNow(active = true, intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs]);
  return now;
}

export function priorityVariant(p: Priority): 'destructive' | 'warning' | 'info' | 'muted' {
  switch (p) {
    case 'P1':
      return 'destructive';
    case 'P2':
      return 'warning';
    case 'P3':
      return 'info';
    default:
      return 'muted';
  }
}

export function PriorityBadge({ priority, className }: { priority: Priority; className?: string }) {
  return (
    <Badge variant={priorityVariant(priority)} className={cn('font-mono font-semibold', className)}>
      {priority}
    </Badge>
  );
}

export function statusVariant(s: TicketStatus): 'success' | 'info' | 'warning' | 'purple' | 'muted' | 'destructive' {
  switch (s) {
    case 'OPEN':
      return 'info';
    case 'IN_PROGRESS':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'RESOLVED':
      return 'purple';
    case 'CLOSED':
      return 'muted';
    case 'REOPENED':
      return 'destructive';
    default:
      return 'muted';
  }
}

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  return (
    <Badge variant={statusVariant(status)} className={className}>
      {status.replace('_', ' ')}
    </Badge>
  );
}

const categoryStyles: Record<Category, string> = {
  INC: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  ISR: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
  CRQ: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300',
  ACT: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
};

export function CategoryBadge({ category, className }: { category: Category; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold', categoryStyles[category], className)}>
      {category}
    </span>
  );
}

export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  if (status === 'NOT_REQUIRED') return null;
  const map: Record<ApprovalStatus, { label: string; variant: 'success' | 'warning' | 'destructive' | 'muted' }> = {
    NOT_REQUIRED: { label: '—', variant: 'muted' },
    PENDING_APPROVAL: { label: 'Menunggu Approval', variant: 'warning' },
    APPROVED: { label: 'Approved', variant: 'success' },
    REJECTED: { label: 'Rejected', variant: 'destructive' },
  };
  const m = map[status];
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

export function liveSla(ticket: Ticket, now: number) {
  let active = ticket.sla?.activeWorkSeconds ?? ticket.activeWorkSeconds ?? 0;
  if (ticket.status === 'IN_PROGRESS' && ticket.workStartedAt) {
    active += Math.max(0, Math.floor((now - new Date(ticket.workStartedAt).getTime()) / 1000));
  }
  const target = ticket.slaTargetSeconds;
  const remaining = target - active;
  const ratio = target > 0 ? remaining / target : 0;
  return { active, target, remaining, ratio };
}

export function SlaCountdown({ ticket, compact = false }: { ticket: Ticket; compact?: boolean }) {
  const running = ticket.status === 'IN_PROGRESS';
  const now = useNow(running);
  const { remaining, ratio } = liveSla(ticket, now);
  const stopped = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED';

  let tone =
    'text-emerald-700 border-emerald-200 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-500/15';
  if (stopped) {
    tone = remaining >= 0
      ? 'text-emerald-700 border-emerald-200 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-500/15'
      : 'text-red-600 border-red-200 bg-red-50 dark:text-red-300 dark:border-red-500/30 dark:bg-red-500/15';
  } else if (ticket.status === 'PENDING')
    tone = 'text-amber-700 border-amber-200 bg-amber-50 dark:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/15';
  else if (remaining <= 0)
    tone = 'text-red-600 border-red-300 bg-red-50 animate-pulse dark:text-red-300 dark:border-red-500/40 dark:bg-red-500/20';
  else if (remaining <= 15 * 60)
    tone = 'text-red-600 border-red-200 bg-red-50 dark:text-red-300 dark:border-red-500/30 dark:bg-red-500/15';
  else if (ratio < 0.5)
    tone = 'text-amber-700 border-amber-200 bg-amber-50 dark:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/15';

  const label = stopped
    ? remaining >= 0
      ? 'MET'
      : 'BREACH'
    : remaining <= 0
      ? `+${formatSeconds(Math.abs(remaining))}`
      : formatSeconds(remaining);

  if (compact) {
    return (
      <span className={cn('inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] tabular-nums', tone)}>
        {ticket.status === 'PENDING' ? '⏸ ' : ''}
        {label}
      </span>
    );
  }

  return (
    <div className={cn('flex items-center gap-2 rounded-md border px-3 py-2', tone)}>
      <div className="flex flex-col">
        <span className="text-[10px] uppercase tracking-wide opacity-70">
          {ticket.status === 'PENDING' ? 'SLA Paused' : remaining <= 0 ? 'SLA Breached' : 'SLA Remaining'}
        </span>
        <span className="font-mono text-lg font-semibold tabular-nums leading-tight">{label}</span>
      </div>
      <div className="ml-auto text-right">
        <div className="text-[10px] uppercase tracking-wide opacity-70">Target</div>
        <div className="font-mono text-xs">{formatSeconds(ticket.slaTargetSeconds)}</div>
      </div>
    </div>
  );
}

export function LiveWorkTimer({ ticket }: { ticket: Ticket }) {
  const running = ticket.status === 'IN_PROGRESS';
  const now = useNow(running);
  let active = ticket.activeWorkSeconds;
  if (running && ticket.workStartedAt) {
    active += Math.max(0, Math.floor((now - new Date(ticket.workStartedAt).getTime()) / 1000));
  }
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn('h-2 w-2 rounded-full', running ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground/40')} />
      <span className="font-mono text-sm font-semibold tabular-nums">{formatSeconds(active)}</span>
    </div>
  );
}
