import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart as TremorBarChart,
  BadgeDelta,
  Card as TremorCard,
  DonutChart,
  Metric,
  ProgressBar,
  Text,
  Title,
} from '@tremor/react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Download,
  Gauge,
  Layers,
  Loader2,
  Scale,
  ShieldCheck,
  Timer,
  TrendingUp,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CategoryBadge, PriorityBadge } from '@/components/ticket-badges';
import { api, downloadFile } from '@/lib/api';
import { cn, daysAgoISO, formatMinutes, todayISO } from '@/lib/utils';
import type { DashboardData, EngineerKpi, KpiResult, PaginatedTickets, Ticket } from '@/lib/types';

function MetricCard({
  label,
  value,
  delta,
  deltaType,
  icon: Icon,
  hint,
  tone = 'indigo',
}: {
  label: string;
  value: string;
  delta?: string;
  deltaType?: 'increase' | 'moderateIncrease' | 'decrease' | 'moderateDecrease' | 'unchanged';
  icon: typeof Activity;
  hint?: string;
  tone?: 'indigo' | 'emerald' | 'rose' | 'amber';
}) {
  const toneMap = {
    indigo: 'text-blue-700 bg-blue-50 ring-blue-200 dark:text-blue-300 dark:bg-blue-500/15 dark:ring-blue-500/30',
    emerald: 'text-emerald-700 bg-emerald-50 ring-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/15 dark:ring-emerald-500/30',
    rose: 'text-rose-700 bg-rose-50 ring-rose-200 dark:text-rose-300 dark:bg-rose-500/15 dark:ring-rose-500/30',
    amber: 'text-amber-700 bg-amber-50 ring-amber-200 dark:text-amber-300 dark:bg-amber-500/15 dark:ring-amber-500/30',
  };
  return (
    <TremorCard className="border-border bg-card !p-4">
      <div className="flex items-start justify-between">
        <div className={cn('flex h-8 w-8 items-center justify-center rounded ring-1', toneMap[tone])}>
          <Icon className="h-4 w-4" />
        </div>
        {delta && deltaType && <BadgeDelta deltaType={deltaType} size="xs">{delta}</BadgeDelta>}
      </div>
      <Text className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</Text>
      <Metric className="mt-0.5 text-2xl font-semibold text-foreground">{value}</Metric>
      {hint && <Text className="mt-0.5 text-[11px] text-muted-foreground">{hint}</Text>}
    </TremorCard>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [from, setFrom] = useState(daysAgoISO(30));
  const [to, setTo] = useState(todayISO());
  const [vizTab, setVizTab] = useState<'ringkasan' | 'analitik'>('ringkasan');
  const [overrideFor, setOverrideFor] = useState<EngineerKpi | null>(null);

  const { data: dash, isLoading: dashLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardData>('/api/dashboard'),
    refetchInterval: 30000,
  });

  const kpiQuery = `date_from=${from}&date_to=${to}`;
  const { data: kpi, isLoading: kpiLoading } = useQuery({
    queryKey: ['kpi', from, to],
    queryFn: () => api.get<KpiResult>(`/api/kpi?${kpiQuery}`),
  });

  const heatmap = useMemo(() => {
    const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const lookup = new Map<string, number>();
    for (const c of dash?.heatmap ?? []) lookup.set(`${c.day}-${c.hour}`, c.count);
    const max = Math.max(1, ...(dash?.heatmap ?? []).map((c) => c.count));
    return { days, lookup, max };
  }, [dash]);

  const exportKpi = async (format: 'xlsx' | 'csv') => {
    try {
      await downloadFile(`/api/kpi/export?${kpiQuery}&format=${format}`, `staff_kpi.${format}`);
      toast.success(`Laporan KPI ${format.toUpperCase()} diunduh`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export gagal');
    }
  };

  const m = dash?.metrics;

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-base font-semibold">
              <Gauge className="h-4 w-4 text-primary" /> Manager Command Center
            </h1>
            <p className="text-[11px] text-muted-foreground">
              KPI tim IP Core · real-time queue &amp; SLA health · periode {from} → {to}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-md border border-border bg-background p-1">
              {[
                { label: '7H', days: 7 },
                { label: '30H', days: 30 },
                { label: '90H', days: 90 },
              ].map((p) => (
                <button
                  key={p.label}
                  onClick={() => {
                    setFrom(daysAgoISO(p.days));
                    setTo(todayISO());
                  }}
                  className="rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-11 w-[145px] text-sm" />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-11 w-[145px] text-sm" />
            <div className="flex items-center rounded-md border border-border bg-background p-0.5 text-[11px]">
              <button
                onClick={() => setVizTab('ringkasan')}
                className={cn('rounded px-2 py-1', vizTab === 'ringkasan' ? 'bg-card text-foreground shadow-subtle' : 'text-muted-foreground hover:text-foreground')}
              >
                Ringkasan
              </button>
              <button
                onClick={() => setVizTab('analitik')}
                className={cn('rounded px-2 py-1', vizTab === 'analitik' ? 'bg-card text-foreground shadow-subtle' : 'text-muted-foreground hover:text-foreground')}
              >
                Analitik
              </button>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm">
                  <Download className="h-3.5 w-3.5" /> Export Laporan KPI
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void exportKpi('xlsx')}>Excel (.xlsx)</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void exportKpi('csv')}>CSV (.csv)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {dashLoading || !m ? (
          <div className="flex items-center justify-center py-10 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat metrik…
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Active P1 / P2"
                value={String(m.activeP1P2)}
                icon={AlertTriangle}
                tone="rose"
                hint={`${m.activeTotal} tiket aktif total`}
                delta={`${dash.statusCounts.IN_PROGRESS} in progress`}
                deltaType="unchanged"
              />
              <MetricCard
                label="Team SLA Compliance"
                value={`${m.teamSlaCompliance}%`}
                icon={ShieldCheck}
                tone="emerald"
                hint={`${m.closedLast30Days} tiket closed (30h)`}
                delta={m.teamSlaCompliance >= 90 ? 'sehat' : 'perhatian'}
                deltaType={m.teamSlaCompliance >= 90 ? 'increase' : 'decrease'}
              />
              <MetricCard
                label="Avg Team MTTR"
                value={formatMinutes(m.avgTeamMttrMinutes)}
                icon={Timer}
                tone="indigo"
                hint="active work, exclude pending"
                delta={`${dash.statusCounts.PENDING} pending`}
                deltaType="unchanged"
              />
              <MetricCard
                label="Approaching Breach"
                value={String(m.approachingBreach)}
                icon={Activity}
                tone="amber"
                hint={`${m.breached} sudah breach`}
                delta="< 30 menit"
                deltaType={m.approachingBreach > 0 ? 'moderateIncrease' : 'decrease'}
              />
            </div>

            {vizTab === 'analitik' && (
            <>
            <div className="grid gap-3 lg:grid-cols-2">
              <TremorCard className="border-border bg-card !p-4">
                <Title className="text-sm text-foreground">Insiden per Root Cause</Title>
                <Text className="text-[11px] text-muted-foreground">Distribusi kategori akar masalah</Text>
                <TremorBarChart
                  className="mt-3 h-56"
                  data={dash.rootCause}
                  index="name"
                  categories={['value']}
                  colors={['blue']}
                  showLegend={false}
                  valueFormatter={(v: number) => `${v} tiket`}
                  yAxisWidth={28}
                />
              </TremorCard>

              <TremorCard className="border-border bg-card !p-4">
                <Title className="text-sm text-foreground">Kategori Aktif</Title>
                <Text className="text-[11px] text-muted-foreground">Distribusi tiket aktif per kategori</Text>
                <div className="mt-2 flex items-center gap-4">
                  <DonutChart
                    className="h-52 w-52"
                    data={dash.byCategory}
                    category="value"
                    index="name"
                    colors={['blue', 'rose', 'emerald', 'amber']}
                    valueFormatter={(v: number) => `${v} tiket`}
                  />
                  <div className="flex-1 space-y-1">
                    {dash.byCategory.map((c) => (
                      <div key={c.name} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-mono text-muted-foreground">{c.name}</span>
                        <span className="font-mono text-foreground">{c.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </TremorCard>
            </div>

            <TremorCard className="border-border bg-card !p-4">
              <div className="flex items-center justify-between">
                <div>
                  <Title className="text-sm text-foreground">Shift Workload Heatmap</Title>
                  <Text className="text-[11px] text-muted-foreground">Volume tiket 7 hari × 24 jam — evaluasi staffing shift</Text>
                </div>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  Low
                  {[0.1, 0.3, 0.55, 0.8, 1].map((a) => (
                    <span key={a} className="h-3 w-3 rounded-sm" style={{ background: `rgba(59,130,246,${a})` }} />
                  ))}
                  High
                </div>
              </div>
              <div className="mt-3 overflow-x-auto">
                <div className="min-w-[640px]">
                  <div className="mb-1 grid grid-cols-[32px_repeat(24,minmax(0,1fr))] gap-0.5">
                    <span />
                    {Array.from({ length: 24 }).map((_, h) => (
                      <span key={h} className="text-center font-mono text-[8px] text-muted-foreground">
                        {h % 3 === 0 ? String(h).padStart(2, '0') : ''}
                      </span>
                    ))}
                  </div>
                  {heatmap.days.map((day) => (
                    <div key={day} className="mb-0.5 grid grid-cols-[32px_repeat(24,minmax(0,1fr))] items-center gap-0.5">
                      <span className="text-[10px] text-muted-foreground">{day}</span>
                      {Array.from({ length: 24 }).map((_, h) => {
                        const count = heatmap.lookup.get(`${day}-${h}`) ?? 0;
                        const alpha = count === 0 ? 0.05 : Math.min(1, 0.12 + (count / heatmap.max) * 0.85);
                        return (
                          <div
                            key={h}
                            title={`${day} ${String(h).padStart(2, '0')}:00 — ${count} tiket`}
                            className="h-4 rounded-sm transition-transform hover:scale-110"
                            style={{ background: `rgba(59,130,246,${alpha})` }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </TremorCard>
            </>
            )}

            {vizTab === 'ringkasan' && (
            <div className="grid gap-3 xl:grid-cols-3">
              <TremorCard className="border-border bg-card !p-4 xl:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <Title className="text-sm text-foreground">Staff KPI Leaderboard</Title>
                    <Text className="text-[11px] text-muted-foreground">Weighted output &amp; compliance per engineer</Text>
                  </div>
                  <Badge variant="outline" className="font-mono text-[10px]">{kpi ? kpi.engineers.length : 0} engineer</Badge>
                </div>

                {kpiLoading || !kpi ? (
                  <div className="flex items-center justify-center py-10 text-xs text-muted-foreground">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Menghitung KPI…
                  </div>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                          <th className="py-2 pr-2 text-left">Engineer</th>
                          <th className="px-2 py-2 text-right">Closed</th>
                          <th className="px-2 py-2 text-right">Points</th>
                          <th className="px-2 py-2 text-right">MTTA</th>
                          <th className="px-2 py-2 text-right">MTTR</th>
                          <th className="px-2 py-2 text-right">SLA%</th>
                          <th className="px-2 py-2 text-right">FTF%</th>
                          <th className="px-2 py-2 text-right">RCA%</th>
                          <th className="py-2 pl-2 text-right"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {kpi.engineers.map((e, idx) => (
                          <tr key={e.engineerId} className="border-b border-border/60 last:border-0 hover:bg-surface">
                            <td className="py-2 pr-2">
                              <div className="flex items-center gap-2">
                                <span className={cn('inline-flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold', idx === 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300' : 'bg-muted text-muted-foreground')}>
                                  {idx + 1}
                                </span>
                                <div className="leading-tight">
                                  <div className="font-medium">{e.engineerName}</div>
                                  <div className="font-mono text-[10px] text-muted-foreground">{e.division ?? '-'}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2 text-right font-mono">{e.ticketsClosed}</td>
                            <td className="px-2 py-2 text-right font-mono font-semibold text-primary">{e.weightedPoints}</td>
                            <td className="px-2 py-2 text-right font-mono">{e.avgMttaMinutes}m</td>
                            <td className="px-2 py-2 text-right font-mono">{e.avgMttrMinutes}m</td>
                            <td className="px-2 py-2 text-right">
                              <span className={cn('font-mono', e.slaCompliance >= 90 ? 'text-emerald-600 dark:text-emerald-400' : e.slaCompliance >= 70 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400')}>
                                {e.slaCompliance}%
                              </span>
                            </td>
                            <td className="px-2 py-2 text-right font-mono">{e.firstTimeFixRate}%</td>
                            <td className="px-2 py-2 text-right font-mono">{e.rcaCompliance}%</td>
                            <td className="py-2 pl-2 text-right">
                              <Button size="xs" variant="ghost" onClick={() => setOverrideFor(e)} title="Override bobot tiket">
                                <Scale className="h-3 w-3" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border text-[11px]">
                          <td className="py-2 pr-2 font-semibold">TEAM</td>
                          <td className="px-2 py-2 text-right font-mono font-semibold">{kpi.team.ticketsClosed}</td>
                          <td className="px-2 py-2 text-right font-mono font-semibold text-primary">{kpi.team.weightedPoints}</td>
                          <td className="px-2 py-2 text-right font-mono">{kpi.team.avgMttaMinutes}m</td>
                          <td className="px-2 py-2 text-right font-mono">{kpi.team.avgMttrMinutes}m</td>
                          <td className="px-2 py-2 text-right font-mono">{kpi.team.slaCompliance}%</td>
                          <td className="px-2 py-2 text-right font-mono">{kpi.team.firstTimeFixRate}%</td>
                          <td className="px-2 py-2 text-right font-mono">{kpi.team.rcaCompliance}%</td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </TremorCard>

              <TremorCard className="border-border bg-card !p-4">
                <Title className="flex items-center gap-1.5 text-sm text-foreground">
                  <Layers className="h-3.5 w-3.5" /> Prioritas Aktif
                </Title>
                <Text className="text-[11px] text-muted-foreground">Tiket aktif dengan prioritas tertinggi</Text>
                <div className="mt-2 space-y-1.5">
                  {(dash.recentActive ?? []).slice(0, 6).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => navigate(`/workspace?ticket=${t.id}`)}
                      className="flex w-full items-center gap-2 rounded border border-border bg-surface px-2 py-1.5 text-left hover:border-primary/40"
                    >
                      <PriorityBadge priority={t.priority} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px]">{t.title}</div>
                        <div className="font-mono text-[9px] text-muted-foreground">{t.ticketId}</div>
                      </div>
                      <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                    </button>
                  ))}
                  {(dash.recentActive ?? []).length === 0 && (
                    <div className="py-6 text-center text-[11px] text-muted-foreground">Tidak ada tiket aktif.</div>
                  )}
                </div>
              </TremorCard>
            </div>
            )}

            {vizTab === 'analitik' && (
            <>
            <div className="grid gap-3 sm:grid-cols-3">
              <TremorCard className="border-border bg-card !p-4">
                <Text className="text-[10px] uppercase tracking-wide text-muted-foreground">Distribusi Kategori Aktif</Text>
                <div className="mt-2 space-y-2">
                  {dash.byCategory.map((c) => (
                    <div key={c.name}>
                      <div className="mb-0.5 flex justify-between text-[11px]">
                        <CategoryBadge category={c.name as Ticket['category']} />
                        <span className="font-mono">{c.value}</span>
                      </div>
                      <ProgressBar value={Math.round((c.value / Math.max(1, ...dash.byCategory.map((x) => x.value))) * 100)} color="blue" className="h-1" />
                    </div>
                  ))}
                </div>
              </TremorCard>
              <TremorCard className="border-border bg-card !p-4">
                <Text className="text-[10px] uppercase tracking-wide text-muted-foreground">Prioritas Aktif</Text>
                <div className="mt-2 space-y-2">
                  {dash.byPriority.map((p) => (
                    <div key={p.name}>
                      <div className="mb-0.5 flex justify-between text-[11px]">
                        <PriorityBadge priority={p.name as Ticket['priority']} />
                        <span className="font-mono">{p.value}</span>
                      </div>
                      <ProgressBar value={Math.round((p.value / Math.max(1, ...dash.byPriority.map((x) => x.value))) * 100)} color="rose" className="h-1" />
                    </div>
                  ))}
                </div>
              </TremorCard>
              <TremorCard className="border-border bg-card !p-4">
                <Text className="text-[10px] uppercase tracking-wide text-muted-foreground">Queue Status</Text>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {Object.entries(dash.statusCounts).map(([k, v]) => (
                    <div key={k} className="rounded border border-border bg-surface py-2">
                      <div className="font-mono text-lg font-semibold">{v}</div>
                      <div className="text-[9px] uppercase text-muted-foreground">{k.replace('_', ' ')}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-1 text-[10px] text-muted-foreground">
                  <TrendingUp className="h-3 w-3" /> {m.closedLast30Days} tiket closed dalam 30 hari
                </div>
              </TremorCard>
            </div>
            </>
            )}
          </>
        )}
      </div>

      {overrideFor && (
        <KpiOverrideDialog engineer={overrideFor} open={!!overrideFor} onOpenChange={(v) => !v && setOverrideFor(null)} />
      )}
    </div>
  );
}

function KpiOverrideDialog({
  engineer,
  open,
  onOpenChange,
}: {
  engineer: EngineerKpi;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['kpi-override-tickets', engineer.engineerId],
    queryFn: () =>
      api.get<PaginatedTickets>(`/api/tickets?assignee_id=${engineer.engineerId}&status=CLOSED&page_size=50&sort_by=createdAt&sort_dir=desc`),
    enabled: open,
  });

  const save = async (ticket: Ticket) => {
    const weight = Number(weights[ticket.id] ?? ticket.effectiveWeight);
    setBusy(ticket.id);
    try {
      await api.post(`/api/tickets/${ticket.id}/weight`, { weight, reason: 'Override dari KPI dashboard' });
      toast.success(`Bobot ${ticket.ticketId} → ${weight}`);
      queryClient.invalidateQueries({ queryKey: ['kpi'] });
      queryClient.invalidateQueries({ queryKey: ['kpi-override-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal override bobot');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-violet-600 dark:text-violet-400" /> Override Bobot — {engineer.engineerName}
          </DialogTitle>
          <DialogDescription>Koreksi bobot tiket CLOSED untuk perhitungan KPI yang adil.</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat tiket…
          </div>
        ) : (
          <div className="max-h-[420px] space-y-1.5 overflow-y-auto scrollbar-thin pr-1">
            {(data?.items ?? []).map((t) => (
              <div key={t.id} className="flex items-center gap-2 rounded border border-border bg-surface p-2">
                <CategoryBadge category={t.category} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px]">{t.title}</div>
                  <div className="font-mono text-[9px] text-muted-foreground">{t.ticketId}</div>
                </div>
                <Select value={weights[t.id] ?? String(t.effectiveWeight)} onValueChange={(v) => setWeights((w) => ({ ...w, [t.id]: v }))}>
                  <SelectTrigger className="h-9 w-[100px] text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 · Low</SelectItem>
                    <SelectItem value="3">3 · Medium</SelectItem>
                    <SelectItem value="5">5 · High</SelectItem>
                  </SelectContent>
                </Select>
                <Button size="xs" disabled={busy === t.id} onClick={() => void save(t)}>
                  {busy === t.id ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Simpan'}
                </Button>
              </div>
            ))}
            {(data?.items ?? []).length === 0 && (
              <div className="py-6 text-center text-xs text-muted-foreground">Belum ada tiket CLOSED pada periode ini.</div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Tutup</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
