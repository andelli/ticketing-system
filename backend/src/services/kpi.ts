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

function computeForTickets(engineer: User, tickets: Ticket[]): EngineerKpi {
  const closed = tickets.filter((t) => t.status === 'CLOSED');
  const resolvedOrClosed = tickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED');

  const weightedPoints = closed.reduce((sum, t) => sum + (t.finalWeight ?? t.complexityWeight), 0);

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
    engineerId: engineer.id,
    engineerName: engineer.name,
    engineerEmail: engineer.email,
    division: engineer.division,
    ticketsClosed: closed.length,
    weightedPoints,
    avgMttaMinutes: round2(avgMtta),
    avgMttrMinutes: round2(avgMttr),
    slaCompliance: round2(slaCompliance),
    firstTimeFixRate: round2(firstTimeFixRate),
    rcaCompliance: round2(rcaCompliance),
    reopenCount: resolvedOrClosed.reduce((s, t) => s + t.reopenCount, 0),
    resolvedCount: resolvedOrClosed.length,
  };
}

function aggregate(rows: EngineerKpi[]): Omit<EngineerKpi, 'engineerId' | 'engineerName' | 'engineerEmail' | 'division'> {
  const totalClosed = rows.reduce((s, r) => s + r.ticketsClosed, 0);
  const totalWeighted = rows.reduce((s, r) => s + r.weightedPoints, 0);
  const totalResolved = rows.reduce((s, r) => s + r.resolvedCount, 0);
  const weightedAvg = (pick: (r: EngineerKpi) => number, denom: (r: EngineerKpi) => number) => {
    const den = rows.reduce((s, r) => s + denom(r), 0);
    if (den === 0) return 0;
    return round2(rows.reduce((s, r) => s + pick(r) * denom(r), 0) / den);
  };
  return {
    ticketsClosed: totalClosed,
    weightedPoints: totalWeighted,
    avgMttaMinutes: weightedAvg((r) => r.avgMttaMinutes, (r) => r.resolvedCount),
    avgMttrMinutes: weightedAvg((r) => r.avgMttrMinutes, (r) => r.resolvedCount),
    slaCompliance: weightedAvg((r) => r.slaCompliance, (r) => r.ticketsClosed),
    firstTimeFixRate: weightedAvg((r) => r.firstTimeFixRate, (r) => r.resolvedCount),
    rcaCompliance: weightedAvg((r) => r.rcaCompliance, (r) => r.resolvedCount),
    reopenCount: rows.reduce((s, r) => s + r.reopenCount, 0),
    resolvedCount: totalResolved,
  };
}

export interface KpiResult {
  range: { from: string; to: string };
  engineers: EngineerKpi[];
  team: ReturnType<typeof aggregate>;
}

export async function computeKpis(range: KpiRange): Promise<KpiResult> {
  const engineers = await prisma.user.findMany({
    where: { role: 'ENGINEER', active: true },
    orderBy: { name: 'asc' },
  });

  const tickets = await prisma.ticket.findMany({
    where: {
      assignedToId: { in: engineers.map((e) => e.id) },
      status: { in: ['RESOLVED', 'CLOSED'] },
    },
  });

  const inRange = tickets.filter((t) => {
    const ref = t.closedAt ?? t.resolvedAt;
    if (!ref) return false;
    return ref >= range.from && ref <= range.to;
  });

  const rows = engineers.map((e) =>
    computeForTickets(
      e,
      inRange.filter((t) => t.assignedToId === e.id),
    ),
  );

  rows.sort((a, b) => b.weightedPoints - a.weightedPoints);

  return {
    range: { from: range.from.toISOString(), to: range.to.toISOString() },
    engineers: rows,
    team: aggregate(rows),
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
