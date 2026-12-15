import type { ApprovalStatus, Prisma, Priority, Role, Ticket } from '@prisma/client';
import { prisma } from '../prisma.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { generateTicketId, getTicketIdFormat } from '../lib/ticketId.js';
import { getSlaTargets, activeWorkSecondsOf, pendingSecondsOf, slaSnapshot } from '../lib/sla.js';
import { writeAudit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { sendWebhook } from '../lib/webhook.js';
import { isTicketVisible } from '../lib/visibility.js';

export interface Actor {
  id: string;
  name: string;
  role: Role;
}

export interface CreateTicketInput {
  category: string;
  priority: Priority;
  title: string;
  description: string;
  requesterName: string;
  requesterDivision?: string | null;
  requesterEmail?: string | null;
  helpdeskTicketId?: string | null;
  customerServiceId?: string | null;
  workOrderNumber?: string | null;
  circuitId?: string | null;
  complexityWeight?: number;
  attachmentIds?: string[];
  isExternalRequest?: boolean;
  channel?: 'WEB' | 'PUBLIC_PORTAL' | 'EMERGENCY';
}

export function validateComplexity(weight: number | undefined | null): number {
  const w = weight ?? 3;
  if (![1, 3, 5].includes(w)) throw badRequest('complexity_weight must be 1, 3, or 5');
  return w;
}

export async function createTicket(input: CreateTicketInput, actor: Actor | null): Promise<Ticket> {
  if (!input.title?.trim()) throw badRequest('Ticket title is required');
  if (!input.description?.trim()) throw badRequest('Ticket description is required');

  const category = await prisma.ticketCategory.findUnique({ where: { code: input.category } });
  if (!category || !category.active) throw badRequest('Ticket category is invalid or inactive');

  if (category.requiresReference && !input.customerServiceId?.trim() && !input.helpdeskTicketId?.trim()) {
    throw badRequest(`Ticket ${category.name} requires a Customer Service ID or Helpdesk Ticket ID`);
  }

  const format = await getTicketIdFormat();
  const targets = await getSlaTargets();
  const sla = targets[input.priority];
  const now = new Date();
  const ticketId = await generateTicketId(input.category, format, now);

  let approvalStatus: ApprovalStatus = 'NOT_REQUIRED';
  if (category.requiresApproval) {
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
      workOrderNumber: input.workOrderNumber ?? null,
      circuitId: input.circuitId ?? null,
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

  broadcast(
    'ticket.created',
    { id: ticket.id, ticketId: ticket.ticketId, category: ticket.category, approvalStatus: ticket.approvalStatus },
    { managerOnly: ticket.approvalStatus === 'PENDING_APPROVAL' },
  );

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
  if (!ticket) throw notFound('Ticket not found');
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
  if (!isTicketVisible(ticket.approvalStatus, actor.role)) throw notFound('Ticket not found');
  if (ticket.status !== 'OPEN' && ticket.status !== 'REOPENED') {
    throw badRequest(`Ticket with status ${ticket.status} cannot be started`);
  }
  const category = await prisma.ticketCategory.findUnique({ where: { code: ticket.category } });
  if (category?.requiresApproval && ticket.approvalStatus !== 'APPROVED') {
    throw forbidden(`Ticket ${category.name} must be approved by a MANAGER before work can start`);
  }

  const now = new Date();
  const isFirstStart = !ticket.mttaSeconds;
  const mtta = isFirstStart
    ? Math.max(0, Math.floor((now.getTime() - ticket.mttaStartedAt.getTime()) / 1000))
    : ticket.mttaSeconds;
  const workerCount = await prisma.ticketWorker.count({ where: { ticketId: ticket.id } });

  await prisma.ticketWorker.upsert({
    where: { ticketId_userId: { ticketId: ticket.id, userId: actor.id } },
    update: {},
    create: { ticketId: ticket.id, userId: actor.id },
  });

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: 'IN_PROGRESS',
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
    metadata: { mttaSeconds: mtta, claimed: workerCount === 0, workerAdded: actor.id },
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, status: 'IN_PROGRESS' });
  return updated;
}

export async function pauseTicket(ticketId: string, actor: Actor, reason: string): Promise<Ticket> {
  if (!reason?.trim()) throw badRequest('Pending reason is required');
  const ticket = await loadTicket(ticketId);
  if (!isTicketVisible(ticket.approvalStatus, actor.role)) throw notFound('Ticket not found');
  if (ticket.status !== 'IN_PROGRESS') throw badRequest('Only IN_PROGRESS tickets can be paused');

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
  if (!isTicketVisible(ticket.approvalStatus, actor.role)) throw notFound('Ticket not found');
  if (ticket.status !== 'PENDING') throw badRequest('Only PENDING tickets can be resumed');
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
  if (!isTicketVisible(ticket.approvalStatus, actor.role)) throw notFound('Ticket not found');
  if (ticket.status !== 'IN_PROGRESS' && ticket.status !== 'PENDING') {
    throw badRequest('Only IN_PROGRESS or PENDING tickets can be resolved');
  }

  const rca = input.rcaSummary?.trim() || ticket.rcaSummary || '';
  const action = input.actionTaken?.trim() || ticket.actionTaken || '';
  if ((ticket.priority === 'P1' || ticket.priority === 'P2') && (!rca || !action)) {
    throw badRequest('P1/P2 tickets require RCA Summary and Action Taken before RESOLVED');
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
  if (!isTicketVisible(ticket.approvalStatus, actor.role)) throw notFound('Ticket not found');
  if (ticket.status !== 'RESOLVED') throw badRequest('Only RESOLVED tickets can be closed');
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
  if (!isTicketVisible(ticket.approvalStatus, actor.role)) throw notFound('Ticket not found');
  if (ticket.approvalStatus === 'REJECTED') throw badRequest('Rejected tickets cannot be reopened');
  if (ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED') {
    throw badRequest('Only RESOLVED or CLOSED tickets can be reopened');
  }
  const base = ticket.resolvedAt ?? ticket.closedAt;
  if (!base) throw badRequest('Ticket has no resolution time');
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
  if (actor.role !== 'MANAGER') throw forbidden('Only MANAGER can approve tickets');
  const ticket = await loadTicket(ticketId);
  const category = await prisma.ticketCategory.findUnique({ where: { code: ticket.category } });
  if (!category?.requiresApproval) throw badRequest('This category does not require approval');
  if (ticket.approvalStatus !== 'PENDING_APPROVAL') {
    throw badRequest('Ticket is not awaiting approval');
  }
  const now = new Date();
  const rejected = decision === 'REJECTED';
  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      approvalStatus: decision,
      finalWeight: decision === 'APPROVED' ? ticket.complexityWeight : ticket.finalWeight,
      ...(rejected ? { status: 'CLOSED', closedAt: now, autoCloseAt: null } : {}),
      lastActivityAt: now,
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
  broadcast(
    'ticket.updated',
    { id: ticket.id, ticketId: ticket.ticketId, approvalStatus: decision, status: updated.status },
    { managerOnly: decision === 'REJECTED' },
  );
  return updated;
}

export async function overrideWeight(
  ticketId: string,
  actor: Actor,
  weight: number,
  reason?: string,
): Promise<Ticket> {
  if (actor.role !== 'MANAGER') throw forbidden('Only MANAGER can override weight');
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

export async function setTicketWorkers(ticketId: string, actor: Actor, userIds: string[]) {
  const ticket = await loadTicket(ticketId);
  if (!isTicketVisible(ticket.approvalStatus, actor.role)) throw notFound('Ticket not found');
  const unique = [...new Set(userIds.filter(Boolean))];

  // Engineers may only add/remove themselves as a worker; only MANAGERs can
  // reassign other people.
  if (actor.role !== 'MANAGER') {
    const currentIds = (
      await prisma.ticketWorker.findMany({ where: { ticketId: ticket.id }, select: { userId: true } })
    ).map((w) => w.userId);
    const others = currentIds.filter((id) => id !== actor.id);
    const keepsOthers = others.every((id) => unique.includes(id));
    const addsOnlySelf = unique.every((id) => id === actor.id || others.includes(id));
    if (!keepsOthers || !addsOnlySelf) throw forbidden('Only a MANAGER can reassign other workers');
  }

  if (unique.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: unique }, active: true },
      select: { id: true, name: true },
    });
    if (users.length !== unique.length) throw badRequest('Workers must be active staff');
  }

  const before = await prisma.ticketWorker.findMany({
    where: { ticketId: ticket.id },
    include: { user: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'asc' },
  });

  await prisma.$transaction(async (tx) => {
    if (unique.length === 0) {
      await tx.ticketWorker.deleteMany({ where: { ticketId: ticket.id } });
    } else {
      await tx.ticketWorker.deleteMany({
        where: { ticketId: ticket.id, userId: { notIn: unique } },
      });
      await tx.ticketWorker.createMany({
        data: unique.map((userId) => ({ ticketId: ticket.id, userId })),
        skipDuplicates: true,
      });
    }
    await tx.ticket.update({ where: { id: ticket.id }, data: { lastActivityAt: new Date() } });
  });

  const workers = await prisma.ticketWorker.findMany({
    where: { ticketId: ticket.id },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: 'asc' },
  });

  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'WORKERS_CHANGED',
    field: 'workers',
    oldValue: before.map((w) => w.user.name).join(', ') || null,
    newValue: workers.map((w) => w.user.name).join(', ') || null,
    metadata: { userIds: unique },
  });
  broadcast('ticket.updated', { id: ticket.id, ticketId: ticket.ticketId, workers: unique });

  const updated = await prisma.ticket.findUnique({
    where: { id: ticket.id },
    include: {
      createdBy: { select: { id: true, name: true, email: true, division: true } },
      workers: {
        include: { user: { select: { id: true, name: true, email: true, division: true } } },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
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

export interface TicketDetailsInput {
  priority?: Priority;
  customerServiceId?: string | null;
  workOrderNumber?: string | null;
}

export async function updateTicketDetails(
  ticketId: string,
  actor: Actor,
  input: TicketDetailsInput,
): Promise<Ticket> {
  if (actor.role !== 'MANAGER') throw forbidden('Only MANAGER can update ticket details');
  const ticket = await loadTicket(ticketId);
  const data: Prisma.TicketUpdateInput = { lastActivityAt: new Date() };

  if (input.priority) {
    const targets = await getSlaTargets();
    data.priority = input.priority;
    data.slaMttaSeconds = targets[input.priority].mttaMinutes * 60;
    data.slaTargetSeconds = targets[input.priority].targetMinutes * 60;
  }
  if (input.customerServiceId !== undefined) {
    data.customerServiceId = input.customerServiceId?.trim() || null;
  }
  if (input.workOrderNumber !== undefined) {
    data.workOrderNumber = input.workOrderNumber?.trim() || null;
  }

  const finalServiceId =
    input.customerServiceId !== undefined ? input.customerServiceId?.trim() || null : ticket.customerServiceId;
  const finalWorkOrder =
    input.workOrderNumber !== undefined ? input.workOrderNumber?.trim() || null : ticket.workOrderNumber;
  if (ticket.category === 'ISR' && ticket.isExternalRequest && !finalServiceId && !finalWorkOrder) {
    throw badRequest('ISR requests require a Service ID or Work Order Number');
  }

  const updated = await prisma.ticket.update({ where: { id: ticket.id }, data });

  await writeAudit(prisma, {
    ticketId: ticket.id,
    userId: actor.id,
    userName: actor.name,
    action: 'TICKET_DETAILS_UPDATED',
    metadata: {
      priority: { from: ticket.priority, to: updated.priority },
      customerServiceId: { from: ticket.customerServiceId, to: updated.customerServiceId },
      workOrderNumber: { from: ticket.workOrderNumber, to: updated.workOrderNumber },
    },
  });
  broadcast('ticket.updated', {
    id: ticket.id,
    ticketId: ticket.ticketId,
    priority: updated.priority,
    customerServiceId: updated.customerServiceId,
    workOrderNumber: updated.workOrderNumber,
  });
  return updated;
}

export type TicketWithRelations = Prisma.TicketGetPayload<{
  include: {
    createdBy: { select: { id: true; name: true; email: true; division: true } };
    workers: { include: { user: { select: { id: true; name: true; email: true; division: true } } } };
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
