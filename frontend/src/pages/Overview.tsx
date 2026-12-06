import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Gauge,
  Inbox,
  Loader2,
  PlayCircle,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CategoryBadge, PriorityBadge, SlaCountdown, StatusBadge } from '@/components/ticket-badges';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatMinutes } from '@/lib/utils';
import type { OverviewData, Ticket } from '@/lib/types';

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'blue',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: typeof Activity;
  tone?: 'blue' | 'rose' | 'amber' | 'emerald' | 'violet';
}) {
  const tones = {
    blue: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/30',
    rose: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30',
    amber: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30',
    violet: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30',
  };
  return (
    <Card className="border-border bg-card">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className={`flex h-8 w-8 items-center justify-center rounded ring-1 ${tones[tone]}`}>
            <Icon className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="mt-0.5 font-display text-2xl font-semibold text-foreground">{value}</div>
        {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border bg-surface px-3 py-2">
      <div className="text-[9px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="font-mono text-sm font-semibold text-foreground">{value}</div>
    </div>
  );
}

function TicketList({
  tickets,
  empty,
  onOpen,
  showApproval,
}: {
  tickets: Ticket[];
  empty: string;
  onOpen: (id: string) => void;
  showApproval?: boolean;
}) {
  if (tickets.length === 0) {
    return <div className="py-8 text-center text-[11px] text-muted-foreground">{empty}</div>;
  }
  return (
    <div className="divide-y divide-border">
      {tickets.map((t) => (
        <button
          key={t.id}
          onClick={() => onOpen(t.id)}
          className="flex w-full items-center gap-2 px-1 py-2 text-left hover:bg-muted/60"
        >
          <CategoryBadge category={t.category} />
          <PriorityBadge priority={t.priority} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] font-medium">{t.title}</div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-muted-foreground">{t.ticketId}</span>
              {showApproval && t.approvalStatus === 'PENDING_APPROVAL' && (
                <Badge variant="warning" className="px-1 py-0 text-[8px]">PENDING APPROVAL</Badge>
              )}
              <StatusBadge status={t.status} />
            </div>
          </div>
          <SlaCountdown ticket={t} compact />
          <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isManager = user?.role === 'MANAGER';
  const { data, isLoading } = useQuery({
    queryKey: ['overview'],
    queryFn: () => api.get<OverviewData>('/api/overview'),
    refetchInterval: 30_000,
  });

  const openTicket = (id: string) => navigate(`/workspace?ticket=${id}`);

  if (isLoading || !data) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading summary…
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-base font-semibold">
              <Gauge className="h-4 w-4 text-primary" /> {isManager ? 'Operations Dashboard' : 'My Dashboard'}
            </h1>
            <p className="text-[11px] text-muted-foreground">
              {isManager
                ? 'Approval queue, active tickets, and unclaimed tickets.'
                : `Personal ticket and KPI summary · ${user?.name ?? ''} · last 30 days.`}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate('/workspace')}>
              <Inbox className="h-3.5 w-3.5" /> Workspace
            </Button>
            {isManager && (
              <Button size="sm" onClick={() => navigate('/dashboard')}>
                <Activity className="h-3.5 w-3.5" /> Command Center
              </Button>
            )}
          </div>
        </div>

        {isManager ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Pending Approval"
                value={data.team?.counts.pendingApproval ?? 0}
                hint="Awaiting manager decision"
                icon={ClipboardCheck}
                tone="amber"
              />
              <StatCard
                label="In Progress"
                value={data.team?.counts.inProgress ?? 0}
                hint="IN PROGRESS by engineers"
                icon={PlayCircle}
                tone="blue"
              />
              <StatCard
                label="Unassigned"
                value={data.team?.counts.unassigned ?? 0}
                hint="OPEN without workers"
                icon={Inbox}
                tone="rose"
              />
              <StatCard
                label="SLA At Risk"
                value={(data.team?.sla.approaching ?? 0) + (data.team?.sla.breached ?? 0)}
                hint={`${data.team?.sla.breached ?? 0} breached · ${data.team?.sla.approaching ?? 0} approaching`}
                icon={AlertTriangle}
                tone="violet"
              />
            </div>

            <div className="grid gap-3 xl:grid-cols-3">
              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <ClipboardCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Pending Approval
                  </CardTitle>
                  <Badge variant="warning">{data.team?.counts.pendingApproval ?? 0}</Badge>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <TicketList
                    tickets={data.team?.approvals ?? []}
                    empty="No tickets awaiting approval."
                    onOpen={openTicket}
                    showApproval
                  />
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <PlayCircle className="h-4 w-4 text-blue-600 dark:text-blue-400" /> In Progress
                  </CardTitle>
                  <Badge variant="info">{data.team?.counts.inProgress ?? 0}</Badge>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <TicketList
                    tickets={data.team?.inProgress ?? []}
                    empty="No tickets in progress."
                    onOpen={openTicket}
                  />
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Inbox className="h-4 w-4 text-rose-600 dark:text-rose-400" /> Unassigned
                  </CardTitle>
                  <Badge variant="destructive">{data.team?.counts.unassigned ?? 0}</Badge>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <TicketList
                    tickets={data.team?.unassigned ?? []}
                    empty="No open tickets without workers."
                    onOpen={openTicket}
                  />
                </CardContent>
              </Card>
            </div>

            {data.tickets.length > 0 && (
              <Card className="border-border bg-card">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">My Tickets</CardTitle>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <TicketList tickets={data.tickets} empty="You have no active tickets." onOpen={openTicket} />
                </CardContent>
              </Card>
            )}
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Active Tickets"
                value={data.counts.active}
                hint={`${data.counts.inProgress} in progress · ${data.counts.pending} pending`}
                icon={Inbox}
                tone="blue"
              />
              <StatCard
                label="SLA Compliance"
                value={`${data.sla.compliance}%`}
                hint={`${data.counts.closed30} tickets closed (30d)`}
                icon={ShieldCheck}
                tone="emerald"
              />
              <StatCard
                label="KPI Points"
                value={data.kpi.weightedPoints}
                hint="Weighted closed tickets (30d)"
                icon={CheckCircle2}
                tone="violet"
              />
              <StatCard
                label="Needs Attention"
                value={data.sla.approaching + data.sla.breached}
                hint={`${data.sla.breached} breached · ${data.sla.approaching} approaching`}
                icon={AlertTriangle}
                tone="amber"
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-5">
              <MiniStat label="Avg MTTA" value={formatMinutes(data.kpi.avgMttaMinutes)} />
              <MiniStat label="Avg MTTR" value={formatMinutes(data.kpi.avgMttrMinutes)} />
              <MiniStat label="First Time Fix" value={`${data.kpi.firstTimeFixRate}%`} />
              <MiniStat label="RCA Compliance" value={`${data.kpi.rcaCompliance}%`} />
              <MiniStat label="Active Team Tickets" value={String(data.counts.teamActive)} />
            </div>

            <div className="grid gap-3 xl:grid-cols-3">
              <Card className="border-border bg-card xl:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Timer className="h-4 w-4 text-primary" /> My Active Tickets
                  </CardTitle>
                  <Badge variant="info">{data.counts.active}</Badge>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <TicketList
                    tickets={data.tickets}
                    empty="No active tickets. Pick one from the queue."
                    onOpen={openTicket}
                  />
                </CardContent>
              </Card>

              <div className="space-y-3">
                <Card className="border-border bg-card">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Needs Attention
                    </CardTitle>
                    <Badge variant="warning">{data.attention.length}</Badge>
                  </CardHeader>
                  <CardContent className="px-3 pb-3">
                    <TicketList
                      tickets={data.attention}
                      empty="No tickets approaching breach."
                      onOpen={openTicket}
                    />
                  </CardContent>
                </Card>

                <Card className="border-border bg-card">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <Activity className="h-4 w-4 text-primary" /> Team Queue
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-2 p-3">
                    <div className="rounded border border-border bg-surface p-2.5">
                      <div className="text-[9px] uppercase tracking-wide text-muted-foreground">Active</div>
                      <div className="font-mono text-lg font-semibold">{data.counts.teamActive}</div>
                    </div>
                    <div className="rounded border border-border bg-surface p-2.5">
                      <div className="text-[9px] uppercase tracking-wide text-muted-foreground">Unclaimed</div>
                      <div className="font-mono text-lg font-semibold">{data.counts.unassigned}</div>
                    </div>
                    <Button className="col-span-2" variant="outline" size="sm" onClick={() => navigate('/workspace')}>
                      <Clock className="h-3.5 w-3.5" /> Open Workspace
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
