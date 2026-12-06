import { prisma } from '../prisma.js';
import { activeWorkSecondsOf, pendingSecondsOf } from '../lib/sla.js';

const ACTIVE_STATUSES = ['OPEN', 'IN_PROGRESS', 'PENDING'] as const;

export async function getDashboard() {
  const now = new Date();
  const last30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [activeTickets, recentClosed, rootCauseRows, byCategory, byPriority] =
    await Promise.all([
      prisma.ticket.findMany({
        where: { status: { in: [...ACTIVE_STATUSES] } },
      }),
      prisma.ticket.findMany({
        where: { status: 'CLOSED', closedAt: { gte: last30 } },
      }),
      prisma.ticket.groupBy({
        by: ['rootCauseCategory'],
        _count: { _all: true },
        where: { rootCauseCategory: { not: null } },
      }),
      prisma.ticket.groupBy({ by: ['category'], _count: { _all: true }, where: { status: { in: [...ACTIVE_STATUSES] } } }),
      prisma.ticket.groupBy({ by: ['priority'], _count: { _all: true }, where: { status: { in: [...ACTIVE_STATUSES] } } }),
    ]);

  const activeP1P2 = activeTickets.filter((t) => t.priority === 'P1' || t.priority === 'P2').length;

  const slaMet = recentClosed.filter((t) => t.activeWorkSeconds <= t.slaTargetSeconds).length;
  const teamSla = recentClosed.length > 0 ? Math.round((slaMet / recentClosed.length) * 1000) / 10 : 0;

  const avgMttr =
    recentClosed.length > 0
      ? Math.round(
          (recentClosed.reduce((s, t) => s + t.activeWorkSeconds, 0) / recentClosed.length / 60) * 100,
        ) / 100
      : 0;

  let approaching = 0;
  let breached = 0;
  for (const t of activeTickets) {
    if (t.status === 'PENDING') continue;
    const active = activeWorkSecondsOf(t, now);
    if (active < t.slaTargetSeconds) {
      if (t.slaTargetSeconds - active < 30 * 60) approaching += 1;
    } else {
      breached += 1;
    }
  }

  const rootCause = rootCauseRows
    .map((r) => ({ name: r.rootCauseCategory || 'Lainnya', value: r._count._all }))
    .sort((a, b) => b.value - a.value);

  const statusCounts = {
    OPEN: activeTickets.filter((t) => t.status === 'OPEN').length,
    IN_PROGRESS: activeTickets.filter((t) => t.status === 'IN_PROGRESS').length,
    PENDING: activeTickets.filter((t) => t.status === 'PENDING').length,
  };

  return {
    metrics: {
      activeP1P2,
      activeTotal: activeTickets.length,
      teamSlaCompliance: teamSla,
      avgTeamMttrMinutes: avgMttr,
      approachingBreach: approaching,
      breached,
      closedLast30Days: recentClosed.length,
    },
    statusCounts,
    byCategory: byCategory.map((c) => ({ name: c.category, value: c._count._all })),
    byPriority: byPriority.map((p) => ({ name: p.priority, value: p._count._all })),
    rootCause,
    recentActive: activeTickets
      .sort((a, b) => {
        const order = { P1: 0, P2: 1, P3: 2, P4: 3 } as Record<string, number>;
        return order[a.priority] - order[b.priority];
      })
      .slice(0, 10)
      .map((t) => ({
        id: t.id,
        ticketId: t.ticketId,
        title: t.title,
        category: t.category,
        priority: t.priority,
        status: t.status,
        slaTargetSeconds: t.slaTargetSeconds,
        activeWorkSeconds: activeWorkSecondsOf(t, now),
        pendingSeconds: pendingSecondsOf(t, now),
      })),
  };
}
