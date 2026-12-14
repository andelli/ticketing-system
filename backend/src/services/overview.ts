import { prisma } from '../prisma.js';
import { activeWorkSecondsOf } from '../lib/sla.js';
import { HIDDEN_APPROVAL_STATUSES } from '../lib/visibility.js';
import type { Prisma } from '@prisma/client';

const ACTIVE_STATUSES = ['OPEN', 'IN_PROGRESS', 'PENDING'] as const;
const PRIORITY_ORDER: Record<string, number> = { P1: 0, P2: 1, P3: 2, P4: 3 };
const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getOverview(userId: string, role: string) {
  const now = new Date();
  const last30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const visibility: Prisma.TicketWhereInput =
    role === 'MANAGER' ? {} : { approvalStatus: { notIn: [...HIDDEN_APPROVAL_STATUSES] as never[] } };

  const [myActive, myClosed, teamActive, unassigned, pendingApprovalCount, inProgressCount] =
    await Promise.all([
      prisma.ticket.findMany({
        where: { ...visibility, workers: { some: { userId } }, status: { in: [...ACTIVE_STATUSES] } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.ticket.findMany({
        where: { workers: { some: { userId } }, status: 'CLOSED', closedAt: { gte: last30 } },
        include: { workers: { select: { userId: true, user: { select: { role: true } } } } },
      }),
      prisma.ticket.count({ where: { ...visibility, status: { in: [...ACTIVE_STATUSES] } } }),
      prisma.ticket.count({
        where: {
          ...visibility,
          workers: { none: {} },
          status: { in: ['OPEN', 'REOPENED'] },
          approvalStatus: { not: 'PENDING_APPROVAL' },
        },
      }),
      prisma.ticket.count({ where: { approvalStatus: 'PENDING_APPROVAL' } }),
      prisma.ticket.count({ where: { ...visibility, status: 'IN_PROGRESS' } }),
    ]);

  let approaching = 0;
  let breached = 0;
  const attention = myActive
    .filter((t) => t.status !== 'PENDING')
    .map((t) => {
      const remaining = t.slaTargetSeconds - activeWorkSecondsOf(t, now);
      if (remaining < 0) breached += 1;
      else if (remaining <= 30 * 60) approaching += 1;
      return { ticket: t, remaining };
    })
    .filter((x) => x.remaining <= 30 * 60)
    .sort((a, b) => a.remaining - b.remaining)
    .slice(0, 5)
    .map((x) => x.ticket);

  const closedCount = myClosed.length;
  const weightedPoints = myClosed.reduce((sum, t) => {
    const weight = t.finalWeight ?? t.complexityWeight;
    const engineerCount = t.workers.filter((w) => w.user.role === 'ENGINEER').length;
    const denominator = role === 'ENGINEER' ? engineerCount : t.workers.length;
    return sum + weight / Math.max(1, denominator);
  }, 0);

  const mttaTickets = myClosed.filter((t) => typeof t.mttaSeconds === 'number');
  const avgMtta =
    mttaTickets.length > 0
      ? mttaTickets.reduce((s, t) => s + (t.mttaSeconds ?? 0), 0) / mttaTickets.length / 60
      : 0;

  const avgMttr =
    closedCount > 0 ? myClosed.reduce((s, t) => s + t.activeWorkSeconds, 0) / closedCount / 60 : 0;

  const slaMet = myClosed.filter((t) => t.activeWorkSeconds <= t.slaTargetSeconds).length;
  const slaCompliance = closedCount > 0 ? (slaMet / closedCount) * 100 : 0;

  const reopened = myClosed.filter((t) => t.reopenCount > 0).length;
  const firstTimeFixRate = closedCount > 0 ? 100 - (reopened / closedCount) * 100 : 100;

  const p1p2 = myClosed.filter((t) => t.priority === 'P1' || t.priority === 'P2');
  const rcaDone = p1p2.filter((t) => (t.rcaSummary ?? '').trim().length > 0).length;
  const rcaCompliance = p1p2.length > 0 ? (rcaDone / p1p2.length) * 100 : 100;

  const tickets = [...myActive].sort((a, b) => {
    const byPriority = (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9);
    return byPriority !== 0 ? byPriority : b.createdAt.getTime() - a.createdAt.getTime();
  });

  let team = null;
  if (role === 'MANAGER') {
    const [approvals, inProgressTickets, unassignedTickets, teamTickets] = await Promise.all([
      prisma.ticket.findMany({
        where: { approvalStatus: 'PENDING_APPROVAL' },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        take: 8,
      }),
      prisma.ticket.findMany({
        where: { status: 'IN_PROGRESS' },
        orderBy: [{ priority: 'asc' }, { lastActivityAt: 'desc' }],
        take: 8,
      }),
      prisma.ticket.findMany({
        where: {
          workers: { none: {} },
          status: { in: ['OPEN', 'REOPENED'] },
          approvalStatus: { not: 'PENDING_APPROVAL' },
        },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        take: 8,
      }),
      prisma.ticket.findMany({ where: { status: { in: [...ACTIVE_STATUSES] } } }),
    ]);

    let teamApproaching = 0;
    let teamBreached = 0;
    for (const t of teamTickets) {
      if (t.status === 'PENDING') continue;
      const remaining = t.slaTargetSeconds - activeWorkSecondsOf(t, now);
      if (remaining < 0) teamBreached += 1;
      else if (remaining <= 30 * 60) teamApproaching += 1;
    }

    team = {
      counts: {
        pendingApproval: pendingApprovalCount,
        inProgress: inProgressCount,
        unassigned,
      },
      sla: { approaching: teamApproaching, breached: teamBreached },
      approvals,
      inProgress: inProgressTickets,
      unassigned: unassignedTickets,
    };
  }

  return {
    counts: {
      active: myActive.length,
      open: myActive.filter((t) => t.status === 'OPEN' || t.status === 'REOPENED').length,
      inProgress: myActive.filter((t) => t.status === 'IN_PROGRESS').length,
      pending: myActive.filter((t) => t.status === 'PENDING').length,
      unassigned,
      teamActive,
      closed30: closedCount,
    },
    sla: {
      compliance: round2(slaCompliance),
      approaching,
      breached,
    },
    kpi: {
      weightedPoints,
      avgMttaMinutes: round2(avgMtta),
      avgMttrMinutes: round2(avgMttr),
      firstTimeFixRate: round2(firstTimeFixRate),
      rcaCompliance: round2(rcaCompliance),
    },
    tickets,
    attention,
    team,
    generatedAt: now.toISOString(),
  };
}
