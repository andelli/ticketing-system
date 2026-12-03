import type { ApprovalStatus, Category, Prisma, Priority, Role, Ticket } from '@prisma/client';
import { prisma } from '../prisma.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { generateTicketId, getTicketIdFormat } from '../lib/ticketId.js';
import { approvalRequired, getSlaTargets, activeWorkSecondsOf, pendingSecondsOf, slaSnapshot } from '../lib/sla.js';
import { writeAudit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { sendWebhook } from '../lib/webhook.js';

export interface Actor {
  id: string;
  name: string;
  role: Role;
}

export interface CreateTicketInput {
  category: Category;
  priority: Priority;
  title: string;
  description: string;
  requesterName: string;
  requesterDivision?: string | null;
  requesterEmail?: string | null;
  helpdeskTicketId?: string | null;
  customerServiceId?: string | null;
  circuitId?: string | null;
  ipPrefix?: string | null;
  complexityWeight?: number;
  attachmentIds?: string[];
  isExternalRequest?: boolean;
  channel?: 'WEB' | 'PUBLIC_PORTAL' | 'EMERGENCY';
}

export function validateComplexity(weight: number | undefined | null): number {
  const w = weight ?? 3;
  if (![1, 3, 5].includes(w)) throw badRequest('complexity_weight harus 1, 3, atau 5');
  return w;
}

export async function createTicket(input: CreateTicketInput, actor: Actor | null): Promise<Ticket> {
  if (!input.title?.trim()) throw badRequest('Judul tiket wajib diisi');
  if (!input.description?.trim()) throw badRequest('Deskripsi tiket wajib diisi');

  if (input.category === 'INC') {
    if (!input.customerServiceId?.trim() && !input.helpdeskTicketId?.trim()) {
      throw badRequest('Customer Service ID atau Helpdesk Ticket ID wajib diisi untuk tiket INC');
    }
  }

  const format = await getTicketIdFormat();
  const targets = await getSlaTargets();
  const sla = targets[input.priority];
  const now = new Date();
  const ticketId = await generateTicketId(input.category, format, now);

  let approvalStatus: ApprovalStatus = 'NOT_REQUIRED';
  if (approvalRequired(input.category)) {
    approvalStatus = actor?.role === 'MANAGER' ? 'APPROVED' : 'PENDING_APPROVAL';
  }

  const complexityWeight = validateComplexity(input.complexityWeight);
  const finalWeight = approvalStatus === 'APPROVED' ? complexityWeight : null;

  const ticket = await prisma.ticket.create({
    data: {
      ticketId,
      category: input.category,
      priority: input.priority,
      title: input.title.trim(),
      description: input.description.trim(),
      status: 'OPEN',
      approvalStatus,
      channel: input.channel ?? (input.isExternalRequest ? 'PUBLIC_PORTAL' : 'WEB'),
      requesterName: input.requesterName?.trim() || actor?.name || 'Unknown',
      requesterDivision: input.requesterDivision ?? null,
      requesterEmail: input.requesterEmail ?? null,
      isExternalRequest: !!input.isExternalRequest,
      createdById: actor?.id ?? null,
      helpdeskTicketId: input.helpdeskTicketId ?? null,
      customerServiceId: input.customerServiceId ?? null,
      circuitId: input.circuitId ?? null,
      ipPrefix: input.ipPrefix ?? null,
      complexityWeight,
      finalWeight,
      slaMttaSeconds: sla.mttaMinutes * 60,
      slaTargetSeconds: sla.targetMinutes * 60,
      mttaStartedAt: now,
    },
  });

  if (input.attachmentIds?.length) {
    await prisma.attachment.updateMany({
      where: { id: { in: input.attachmentIds }, ticketId: null, worklogId: null },
      data: { ticketId: ticket.id },
    });
  }

  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor?.id ?? null,
    userName: actor?.name ?? (input.requesterName || 'Public Requester'),
    action: 'TICKET_CREATED',
    newValue: ticket.ticketId,
    metadata: {
      category: ticket.category,
      priority: ticket.priority,
      approvalStatus: ticket.approvalStatus,
      external: ticket.isExternalRequest,
    },
  });

  broadcast('ticket.created', { id: ticket.id, ticketId: ticket.ticketId, category: ticket.category });

  if (ticket.priority === 'P1' || ticket.priority === 'P2') {
    void sendWebhook('ticket.created.p1p2', {
      ticketId: ticket.ticketId,
      title: ticket.title,
      priority: ticket.priority,
      category: ticket.category,
    });
  }
  if (ticket.isExternalRequest) {
    void sendWebhook('ticket.created.external_isr', {
      ticketId: ticket.ticketId,
      title: ticket.title,
      division: ticket.requesterDivision,
    });
  }

  return ticket;
}

async function loadTicket(id: string): Promise<Ticket> {
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) throw notFound('Tiket tidak ditemukan');
  return ticket;
}

function accrueWork(ticket: Ticket, now: Date): number {
  if (ticket.status === 'IN_PROGRESS' && ticket.workStartedAt) {
    return activeWorkSecondsOf(ticket, now);
  }
  return ticket.activeWorkSeconds;
}

function accruePending(ticket: Ticket, now: Date): number {
  if (ticket.status === 'PENDING' && ticket.pendingStartedAt) {
    return pendingSecondsOf(ticket, now);
  }
  return ticket.pendingSeconds;
}

export async function startTicket(ticketId: string, actor: Actor): Promise<Ticket> {
  const ticket = await loadTicket(ticketId);
  if (ticket.status !== 'OPEN' && ticket.status !== 'REOPENED') {
    throw badRequest(`Tiket berstatus ${ticket.status} tidak bisa dimulai`);
  }
  if (approvalRequired(ticket.category) && ticket.approvalStatus !== 'APPROVED') {
    throw forbidden('Tiket ISR/CRQ/ACT harus disetujui MANAGER sebelum dikerjakan');
  }

  const now = new Date();
  const isFirstStart = !ticket.mttaSeconds;
  const mtta = isFirstStart
    ? Math.max(0, Math.floor((now.getTime() - ticket.mttaStartedAt.getTime()) / 1000))
    : ticket.mttaSeconds;

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: 'IN_PROGRESS',
      assignedToId: ticket.assignedToId ?? actor.id,
      acknowledgedAt: ticket.acknowledgedAt ?? now,
      mttaSeconds: mtta,
      workStartedAt: now,
      lastActivityAt: now,
    },
  });

  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'STATUS_IN_PROGRESS',
    field: 'status',
    oldValue: ticket.status,
    newValue: 'IN_PROGRESS',
    metadata: { mttaSeconds: mtta, claimed: !ticket.assignedToId },
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, status: 'IN_PROGRESS' });
  return updated;
}

export async function pauseTicket(ticketId: string, actor: Actor, reason: string): Promise<Ticket> {
  if (!reason?.trim()) throw badRequest('Alasan pending wajib diisi');
  const ticket = await loadTicket(ticketId);
  if (ticket.status !== 'IN_PROGRESS') throw badRequest('Hanya tiket IN_PROGRESS yang bisa dipause');

  const now = new Date();
  const active = accrueWork(ticket, now);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.pendingLog.create({
      data: { ticketId: ticket.id, reason: reason.trim(), createdById: actor.id, startedAt: now },
    });
    return tx.ticket.update({
      where: { id: ticket.id },
      data: {
        status: 'PENDING',
        activeWorkSeconds: active,
        workStartedAt: null,
        pendingStartedAt: now,
        lastActivityAt: now,
      },
    });
  });

  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'STATUS_PENDING',
    field: 'status',
    oldValue: 'IN_PROGRESS',
    newValue: 'PENDING',
    metadata: { reason: reason.trim() },
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, status: 'PENDING' });
  return updated;
}

export async function resumeTicket(ticketId: string, actor: Actor): Promise<Ticket> {
  const ticket = await loadTicket(ticketId);
  if (ticket.status !== 'PENDING') throw badRequest('Hanya tiket PENDING yang bisa dilanjutkan');
  const now = new Date();
  const pending = accruePending(ticket, now);

  const updated = await prisma.$transaction(async (tx) => {
    const openLog = await tx.pendingLog.findFirst({
      where: { ticketId: ticket.id, endedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (openLog) {
      await tx.pendingLog.update({
        where: { id: openLog.id },
        data: {
          endedAt: now,
          durationSeconds: Math.max(0, Math.floor((now.getTime() - openLog.startedAt.getTime()) / 1000)),
        },
      });
    }
    return tx.ticket.update({
      where: { id: ticket.id },
      data: {
        status: 'IN_PROGRESS',
        pendingSeconds: pending,
        pendingStartedAt: null,
        workStartedAt: now,
        lastActivityAt: now,
      },
    });
  });

  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'STATUS_RESUMED',
    field: 'status',
    oldValue: 'PENDING',
    newValue: 'IN_PROGRESS',
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, status: 'IN_PROGRESS' });
  return updated;
}

export interface ResolveInput {
  rcaSummary?: string | null;
  actionTaken?: string | null;
  rootCauseCategory?: string | null;
  complexityWeight?: number;
}

export async function resolveTicket(ticketId: string, actor: Actor, input: ResolveInput): Promise<Ticket> {
  const ticket = await loadTicket(ticketId);
  if (ticket.status !== 'IN_PROGRESS' && ticket.status !== 'PENDING') {
    throw badRequest('Hanya tiket IN_PROGRESS/PENDING yang bisa di-resolve');
  }

  const rca = input.rcaSummary?.trim() || ticket.rcaSummary || '';
  const action = input.actionTaken?.trim() || ticket.actionTaken || '';
  if ((ticket.priority === 'P1' || ticket.priority === 'P2') && (!rca || !action)) {
    throw badRequest('Tiket P1/P2 wajib mengisi RCA Summary dan Action Taken sebelum RESOLVED');
  }

  const complexityWeight = input.complexityWeight
    ? validateComplexity(input.complexityWeight)
    : ticket.complexityWeight;

  const now = new Date();
  const active = accrueWork(ticket, now);
  const pending = accruePending(ticket, now);
  const autoCloseAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  if (ticket.status === 'PENDING') {
    const openLog = await prisma.pendingLog.findFirst({
      where: { ticketId: ticket.id, endedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (openLog) {
      await prisma.pendingLog.update({
        where: { id: openLog.id },
        data: {
          endedAt: now,
          durationSeconds: Math.max(0, Math.floor((now.getTime() - openLog.startedAt.getTime()) / 1000)),
        },
      });
    }
  }

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: 'RESOLVED',
      activeWorkSeconds: active,
      pendingSeconds: pending,
      workStartedAt: null,
      pendingStartedAt: null,
      resolvedAt: now,
      autoCloseAt,
      rcaSummary: rca || null,
      actionTaken: action || null,
      rootCauseCategory: input.rootCauseCategory ?? ticket.rootCauseCategory ?? null,
      complexityWeight,
      finalWeight: ticket.finalWeight ?? complexityWeight,
      lastActivityAt: now,
    },
  });

  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'STATUS_RESOLVED',
    field: 'status',
    oldValue: ticket.status,
    newValue: 'RESOLVED',
    metadata: { rootCauseCategory: updated.rootCauseCategory, activeWorkSeconds: active },
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, status: 'RESOLVED' });
  return updated;
}

export async function closeTicket(ticketId: string, actor: Actor): Promise<Ticket> {
  const ticket = await loadTicket(ticketId);
  if (ticket.status !== 'RESOLVED') throw badRequest('Hanya tiket RESOLVED yang bisa di-close');
  const now = new Date();
  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: 'CLOSED',
      closedAt: now,
      autoCloseAt: null,
      finalWeight: ticket.finalWeight ?? ticket.complexityWeight,
      lastActivityAt: now,
    },
  });
  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'STATUS_CLOSED',
    field: 'status',
    oldValue: 'RESOLVED',
    newValue: 'CLOSED',
    metadata: { closedBy: 'manual' },
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, status: 'CLOSED' });
  return updated;
}

export async function reopenTicket(ticketId: string, actor: Actor, reason?: string): Promise<Ticket> {
  const ticket = await loadTicket(ticketId);
  if (ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED') {
    throw badRequest('Hanya tiket RESOLVED/CLOSED yang bisa dibuka ulang');
  }
  const base = ticket.resolvedAt ?? ticket.closedAt;
  if (!base) throw badRequest('Tiket tidak memiliki waktu resolusi');
  const within48h = Date.now() - new Date(base).getTime() <= 48 * 60 * 60 * 1000;
  const now = new Date();

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: 'IN_PROGRESS',
      reopenCount: { increment: 1 },
      hasReopenPenalty: within48h ? true : ticket.hasReopenPenalty,
      lastReopenedAt: now,
      resolvedAt: null,
      closedAt: null,
      autoCloseAt: null,
      workStartedAt: now,
      lastActivityAt: now,
    },
  });
  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'STATUS_REOPENED',
    field: 'status',
    oldValue: ticket.status,
    newValue: 'IN_PROGRESS',
    metadata: { within48h, reason: reason ?? null },
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, status: 'IN_PROGRESS' });
  if (within48h) {
    void sendWebhook('ticket.reopened', { ticketId: ticket.ticketId, title: ticket.title });
  }
  return updated;
}

export async function decideApproval(
  ticketId: string,
  actor: Actor,
  decision: 'APPROVED' | 'REJECTED',
  note?: string,
): Promise<Ticket> {
  if (actor.role !== 'MANAGER') throw forbidden('Hanya MANAGER yang dapat menyetujui tiket');
  const ticket = await loadTicket(ticketId);
  if (!approvalRequired(ticket.category)) throw badRequest('Kategori ini tidak memerlukan approval');
  if (ticket.approvalStatus !== 'PENDING_APPROVAL') {
    throw badRequest('Tiket tidak dalam status menunggu approval');
  }
  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      approvalStatus: decision,
      finalWeight: decision === 'APPROVED' ? ticket.complexityWeight : ticket.finalWeight,
      lastActivityAt: new Date(),
    },
  });
  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
    field: 'approvalStatus',
    oldValue: 'PENDING_APPROVAL',
    newValue: decision,
    metadata: note ? { note } : undefined,
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, approvalStatus: decision });
  return updated;
}

export async function overrideWeight(
  ticketId: string,
  actor: Actor,
  weight: number,
  reason?: string,
): Promise<Ticket> {
  if (actor.role !== 'MANAGER') throw forbidden('Hanya MANAGER yang dapat override bobot');
  const ticket = await loadTicket(ticketId);
  const w = validateComplexity(weight);
  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      finalWeight: w,
      weightOverriddenById: actor.id,
      weightOverrideReason: reason ?? null,
      lastActivityAt: new Date(),
    },
  });
  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'WEIGHT_OVERRIDDEN',
    field: 'finalWeight',
    oldValue: String(ticket.finalWeight ?? ticket.complexityWeight),
    newValue: String(w),
    metadata: reason ? { reason } : undefined,
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, finalWeight: w });
  return updated;
}

export async function assignTicket(ticketId: string, actor: Actor, assigneeId: string | null): Promise<Ticket> {
  const ticket = await loadTicket(ticketId);
  if (assigneeId) {
    const user = await prisma.user.findUnique({ where: { id: assigneeId } });
    if (!user || user.role !== 'ENGINEER') throw badRequest('Assignee harus engineer yang valid');
  }
  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: { assignedToId: assigneeId, lastActivityAt: new Date() },
  });
  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'ASSIGNEE_CHANGED',
    field: 'assignedToId',
    oldValue: ticket.assignedToId,
    newValue: assigneeId,
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, assignedToId: assigneeId });
  return updated;
}

export interface SerializedSla {
  activeWorkSeconds: number;
  pendingSeconds: number;
  slaTargetSeconds: number;
  remainingSeconds: number;
  running: boolean;
  breached: boolean;
  activeWorkMinutes: number;
  pendingMinutes: number;
  targetMinutes: number;
}

export type TicketWithRelations = Prisma.TicketGetPayload<{
  include: {
    assignedTo: { select: { id: true; name: true; email: true } };
    createdBy: { select: { id: true; name: true; email: true } };
  };
}>;

export function serializeTicket<T extends Ticket>(ticket: T) {
  const snapshot = slaSnapshot(ticket);
  return {
    ...ticket,
    sla: {
      ...snapshot,
      activeWorkMinutes: Math.round((snapshot.activeWorkSeconds / 60) * 100) / 100,
      pendingMinutes: Math.round((snapshot.pendingSeconds / 60) * 100) / 100,
      targetMinutes: Math.round((snapshot.slaTargetSeconds / 60) * 100) / 100,
    } satisfies SerializedSla,
    effectiveWeight: ticket.finalWeight ?? ticket.complexityWeight,
  };
}

export { loadTicket };
