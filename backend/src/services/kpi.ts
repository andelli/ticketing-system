import type { Priority, Ticket, User } from '@prisma/client';
import { prisma } from '../prisma.js';
import { activeWorkSecondsOf } from '../lib/sla.js';

export interface KpiRange {
  from: Date;
  to: Date;
}

export function parseRange(dateFrom?: string, dateTo?: string): KpiRange {
  const now = new Date();
  const from = dateFrom ? new Date(dateFrom) : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = dateTo ? new Date(dateTo) : now;
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new Error('Invalid date range');
  }
  if (dateTo && dateTo.length <= 10) to.setHours(23, 59, 59, 999);
  return { from, to };
}

export interface EngineerKpi {
  engineerId: string;
  engineerName: string;
  engineerEmail: string;
  division: string | null;
  ticketsClosed: number;
  weightedPoints: number;
  avgMttaMinutes: number;
  avgMttrMinutes: number;
  slaCompliance: number;
  firstTimeFixRate: number;
  rcaCompliance: number;
  reopenCount: number;
  resolvedCount: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

type KpiTicket = Ticket & { workers: { userId: string; user: { role: string } }[] };

type KpiMetrics = Omit<EngineerKpi, 'engineerId' | 'engineerName' | 'engineerEmail' | 'division'>;

function computeMetrics(tickets: KpiTicket[], shareOf: (ticket: KpiTicket) => number): KpiMetrics {
  const closed = tickets.filter((t) => t.status === 'CLOSED');
  const resolvedOrClosed = tickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED');

  const weightedPoints = closed.reduce((sum, t) => sum + shareOf(t), 0);

  const mttaTickets = tickets.filter((t) => typeof t.mttaSeconds === 'number');
  const avgMtta =
    mttaTickets.length > 0
      ? mttaTickets.reduce((s, t) => s + (t.mttaSeconds ?? 0), 0) / mttaTickets.length / 60
      : 0;

  const avgMttr =
    resolvedOrClosed.length > 0
      ? resolvedOrClosed.reduce((s, t) => s + t.activeWorkSeconds, 0) / resolvedOrClosed.length / 60
      : 0;

  const slaMet = closed.filter((t) => t.activeWorkSeconds <= t.slaTargetSeconds).length;
  const slaCompliance = closed.length > 0 ? (slaMet / closed.length) * 100 : 0;

  const reopened = resolvedOrClosed.filter((t) => t.reopenCount > 0).length;
  const firstTimeFixRate =
    resolvedOrClosed.length > 0 ? 100 - (reopened / resolvedOrClosed.length) * 100 : 100;

  const p1p2 = tickets.filter((t) => t.priority === 'P1' || t.priority === 'P2');
  const rcaDone = p1p2.filter((t) => (t.rcaSummary ?? '').trim().length > 0).length;
  const rcaCompliance = p1p2.length > 0 ? (rcaDone / p1p2.length) * 100 : 100;

  return {
    ticketsClosed: closed.length,
    weightedPoints: round2(weightedPoints),
    avgMttaMinutes: round2(avgMtta),
    avgMttrMinutes: round2(avgMttr),
    slaCompliance: round2(slaCompliance),
    firstTimeFixRate: round2(firstTimeFixRate),
    rcaCompliance: round2(rcaCompliance),
    reopenCount: resolvedOrClosed.reduce((s, t) => s + t.reopenCount, 0),
    resolvedCount: resolvedOrClosed.length,
  };
}

function computeForTickets(engineer: User, tickets: KpiTicket[], shareOf: (ticket: KpiTicket) => number): EngineerKpi {
  return {
    engineerId: engineer.id,
    engineerName: engineer.name,
    engineerEmail: engineer.email,
    division: engineer.division,
    ...computeMetrics(tickets, shareOf),
  };
}

export interface KpiResult {
  range: { from: string; to: string };
  engineers: EngineerKpi[];
  team: KpiMetrics;
}

export async function computeKpis(range: KpiRange): Promise<KpiResult> {
  const engineers = await prisma.user.findMany({
    where: { role: 'ENGINEER', active: true },
    orderBy: { name: 'asc' },
  });

  const tickets = await prisma.ticket.findMany({
    where: {
      workers: { some: { userId: { in: engineers.map((e) => e.id) } } },
      status: { in: ['RESOLVED', 'CLOSED'] },
    },
    include: { workers: { select: { userId: true, user: { select: { role: true } } } } },
  });

  const inRange = tickets.filter((t) => {
    const ref = t.closedAt ?? t.resolvedAt;
    if (!ref) return false;
    return ref >= range.from && ref <= range.to;
  });

  const rows = engineers.map((e) =>
    computeForTickets(
      e,
      inRange.filter((t) => t.workers.some((w) => w.userId === e.id)),
      (t) =>
        (t.finalWeight ?? t.complexityWeight) /
        Math.max(1, t.workers.filter((w) => w.user.role === 'ENGINEER').length),
    ),
  );

  rows.sort((a, b) => b.weightedPoints - a.weightedPoints);

  return {
    range: { from: range.from.toISOString(), to: range.to.toISOString() },
    engineers: rows,
    team: computeMetrics(inRange, (t) => t.finalWeight ?? t.complexityWeight),
  };
}

export function slaResult(ticket: Pick<Ticket, 'activeWorkSeconds' | 'slaTargetSeconds'>): 'MET' | 'BREACHED' {
  return ticket.activeWorkSeconds <= ticket.slaTargetSeconds ? 'MET' : 'BREACHED';
}

export function priorityOf(p: string): Priority {
  return p as Priority;
}

export function liveActiveSeconds(ticket: Ticket): number {
  return activeWorkSecondsOf(ticket);
}
