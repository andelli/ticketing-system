import { prisma } from './prisma.js';
import { activeWorkSecondsOf } from './lib/sla.js';
import { writeAudit } from './lib/audit.js';
import { broadcast } from './lib/events.js';
import { sendWebhook } from './lib/webhook.js';

async function autoCloseResolved() {
  const due = await prisma.ticket.findMany({
    where: { status: 'RESOLVED', autoCloseAt: { lte: new Date() } },
  });
  for (const ticket of due) {
    const closed = await prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        autoCloseAt: null,
        finalWeight: ticket.finalWeight ?? ticket.complexityWeight,
      },
    });
    await writeAudit(prisma, {
      ticketId: ticket.id,
      userName: 'SYSTEM',
      action: 'STATUS_CLOSED',
      field: 'status',
      oldValue: 'RESOLVED',
      newValue: 'CLOSED',
      metadata: { closedBy: 'auto-close-24h' },
    });
    broadcast('ticket.updated', { id: closed.id, ticketId: closed.ticketId, status: 'CLOSED' });
  }
}

async function slaBreachWarnings() {
  const now = new Date();
  const active = await prisma.ticket.findMany({
    where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
  });
  if (active.length === 0) return;

  const recent = await prisma.auditLog.findMany({
    where: {
      action: 'SLA_BREACH_WARNING',
      createdAt: { gte: new Date(now.getTime() - 30 * 60 * 1000) },
      ticketId: { not: null },
    },
    select: { ticketId: true },
  });
  const warned = new Set(recent.map((r) => r.ticketId));

  for (const ticket of active) {
    if (warned.has(ticket.id)) continue;
    const activeSecs = activeWorkSecondsOf(ticket, now);
    const remaining = ticket.slaTargetSeconds - activeSecs;
    if (remaining > 0 && remaining <= 15 * 60) {
      await writeAudit(prisma, {
        ticketId: ticket.id,
        userName: 'SYSTEM',
        action: 'SLA_BREACH_WARNING',
        metadata: { remainingSeconds: remaining },
      });
      broadcast('sla.warning', { id: ticket.id, ticketId: ticket.ticketId, remainingSeconds: remaining });
      void sendWebhook('sla.breach_warning', {
        ticketId: ticket.ticketId,
        title: ticket.title,
        priority: ticket.priority,
        remainingMinutes: Math.round(remaining / 60),
      });
    }
  }
}

export function startJobs() {
  const autoClose = setInterval(() => {
    autoCloseResolved().catch(() => undefined);
  }, 60 * 1000);
  const slaWatch = setInterval(() => {
    slaBreachWarnings().catch(() => undefined);
  }, 60 * 1000);
  autoClose.unref();
  slaWatch.unref();
}
