import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';
import { badRequest, notFound } from '../lib/errors.js';
import { broadcast } from '../lib/events.js';
import { writeAudit } from '../lib/audit.js';
import { buildTicketWhere, type TicketQuery } from '../services/ticketQuery.js';
import { isTicketVisible } from '../lib/visibility.js';
import {
  createTicket,
  startTicket,
  pauseTicket,
  resumeTicket,
  resolveTicket,
  closeTicket,
  reopenTicket,
  decideApproval,
  overrideWeight,
  setTicketWorkers,
  updateTicketDetails,
  serializeTicket,
  type Actor,
} from '../services/tickets.js';
import { exportTickets } from '../services/export.js';

const actorOf = (request: { user: { sub: string; name: string; role: 'ENGINEER' | 'MANAGER' } }): Actor => ({
  id: request.user.sub,
  name: request.user.name,
  role: request.user.role,
});

const priorityEnum = z.enum(['P1', 'P2', 'P3', 'P4']);

const createSchema = z.object({
  category: z.string().min(1).max(12),
  priority: priorityEnum,
  title: z.string().min(3),
  description: z.string().min(3),
  requesterName: z.string().optional(),
  requesterDivision: z.string().optional().nullable(),
  requesterEmail: z.string().optional().nullable(),
  helpdeskTicketId: z.string().optional().nullable(),
  customerServiceId: z.string().optional().nullable(),
  circuitId: z.string().optional().nullable(),
  complexityWeight: z.number().int().optional(),
  attachmentIds: z.array(z.string()).optional(),
  channel: z.enum(['WEB', 'PUBLIC_PORTAL', 'EMERGENCY']).optional(),
});

export async function ticketRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: [app.authenticate] }, async (request) => {
    const q = request.query as Record<string, string>;
    const where = buildTicketWhere(q as TicketQuery, request.user.sub, request.user.role);
    const page = Math.max(1, parseInt(q.page || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(q.page_size || '25', 10) || 25));

    const SORTABLE = new Set([
      'createdAt', 'updatedAt', 'lastActivityAt', 'priority', 'status', 'ticketId',
      'resolvedAt', 'closedAt', 'mttaStartedAt', 'slaTargetSeconds',
    ]);
    const sortBy = SORTABLE.has(q.sort_by) ? q.sort_by : 'createdAt';
    const sortDir: 'asc' | 'desc' = q.sort_dir === 'asc' ? 'asc' : 'desc';
    const orderBy = [{ [sortBy]: sortDir }] as Prisma.TicketOrderByWithRelationInput[];

    const [total, tickets] = await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          createdBy: { select: { id: true, name: true, email: true, division: true } },
          workers: {
            include: { user: { select: { id: true, name: true, email: true, division: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
    ]);

    return { items: tickets.map(serializeTicket), total, page, pageSize };
  });

  app.get('/export', { preHandler: [app.authenticate, app.requireManager] }, async (request, reply) => {
    const q = request.query as Record<string, string>;
    const format = q.format === 'csv' ? 'csv' : 'xlsx';
    const where = buildTicketWhere(q as TicketQuery, request.user.sub, request.user.role);
    const { buffer, contentType } = await exportTickets(where, format);
    const filename = `tickets_${new Date().toISOString().slice(0, 10)}.${format}`;
    reply.header('Content-Type', contentType);
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return reply.send(buffer);
  });

  app.post('/', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid ticket data', parsed.error.flatten());
    const data = parsed.data;
    const actor = actorOf(request);
    const ticket = await createTicket(
      {
        ...data,
        requesterName: data.requesterName || actor.name,
        isExternalRequest: data.category === 'ISR' && data.channel === 'PUBLIC_PORTAL',
      },
      actor,
    );
    reply.code(201);
    return { ticket: serializeTicket(ticket) };
  });

  app.post('/emergency', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = z
      .object({
        title: z.string().min(3),
        customerServiceId: z.string().optional(),
        helpdeskTicketId: z.string().optional(),
        description: z.string().optional(),
        startedAt: z.string().optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Incomplete emergency data', parsed.error.flatten());

    const actor = actorOf(request);
    let ticket = await createTicket(
      {
        category: 'INC',
        priority: 'P1',
        title: parsed.data.title,
        description: parsed.data.description || `Emergency quick-log P1 oleh ${actor.name}`,
        requesterName: actor.name,
        customerServiceId: parsed.data.customerServiceId,
        helpdeskTicketId: parsed.data.helpdeskTicketId,
        complexityWeight: 5,
        channel: 'EMERGENCY',
      },
      actor,
    );

    if (parsed.data.startedAt) {
      const startedAt = new Date(parsed.data.startedAt);
      if (!Number.isNaN(startedAt.getTime())) {
        ticket = await prisma.ticket.update({
          where: { id: ticket.id },
          data: { mttaStartedAt: startedAt, createdAt: startedAt },
        });
        await writeAudit(prisma, {
          ticketId: ticket.id,
          userId: actor.id,
          userName: actor.name,
          action: 'EMERGENCY_LOGGED',
          metadata: { startedAt: startedAt.toISOString() },
        });
      }
    }
    reply.code(201);
    return { ticket: serializeTicket(ticket) };
  });

  app.get('/:id', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true, email: true, division: true } },
        workers: {
          include: { user: { select: { id: true, name: true, email: true, division: true } } },
          orderBy: { createdAt: 'asc' },
        },
        weightOverriddenBy: { select: { id: true, name: true } },
        worklogs: {
          orderBy: { createdAt: 'asc' },
          include: {
            user: { select: { id: true, name: true } },
            attachments: true,
          },
        },
        attachments: { where: { worklogId: null } },
        pendingLogs: { orderBy: { startedAt: 'asc' } },
        auditLogs: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!ticket) throw notFound('Ticket not found');
    if (!isTicketVisible(ticket.approvalStatus, request.user.role)) throw notFound('Ticket not found');
    return { ticket: serializeTicket(ticket) };
  });

  app.get('/:id/audit', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const ticket = await prisma.ticket.findUnique({ where: { id }, select: { approvalStatus: true } });
    if (!ticket) throw notFound('Ticket not found');
    if (!isTicketVisible(ticket.approvalStatus, request.user.role)) throw notFound('Ticket not found');
    const logs = await prisma.auditLog.findMany({
      where: { ticketId: id },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { id: true, name: true } } },
    });
    return { logs };
  });

  app.post('/:id/worklogs', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = z
      .object({
        body: z.string().optional(),
        isInternal: z.boolean().optional(),
        isPublicUpdate: z.boolean().optional(),
        attachmentIds: z.array(z.string()).optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid worklog data');
    const body = (parsed.data.body || '').trim();
    const attachmentIds = parsed.data.attachmentIds || [];
    if (!body && attachmentIds.length === 0) throw badRequest('Worklog cannot be empty');

    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) throw notFound('Ticket not found');
    if (!isTicketVisible(ticket.approvalStatus, request.user.role)) throw notFound('Ticket not found');

    const worklog = await prisma.worklog.create({
      data: {
        ticketId: id,
        userId: request.user.sub,
        authorName: request.user.name,
        body: body || '(lampiran)',
        isInternal: parsed.data.isInternal ?? true,
        isPublicUpdate: parsed.data.isPublicUpdate ?? false,
      },
    });

    if (attachmentIds.length) {
      await prisma.attachment.updateMany({
        where: { id: { in: attachmentIds }, worklogId: null },
        data: { worklogId: worklog.id, ticketId: id },
      });
    }

    await prisma.ticket.update({ where: { id }, data: { lastActivityAt: new Date() } });
    await writeAudit(prisma, {
      ticketId: id,
      userId: request.user.sub,
      userName: request.user.name,
      action: 'WORKLOG_ADDED',
      metadata: { public: parsed.data.isPublicUpdate ?? false, attachments: attachmentIds.length },
    });
    broadcast('ticket.worklog', { id, ticketId: ticket.ticketId });

    const full = await prisma.worklog.findUnique({
      where: { id: worklog.id },
      include: { user: { select: { id: true, name: true } }, attachments: true },
    });
    reply.code(201);
    return { worklog: full };
  });

  app.post('/:id/start', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    return { ticket: serializeTicket(await startTicket(id, actorOf(request))) };
  });

  app.post('/:id/pause', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = z.object({ reason: z.string().min(1) }).safeParse(request.body);
    if (!parsed.success) throw badRequest('Pending reason is required');
    return { ticket: serializeTicket(await pauseTicket(id, actorOf(request), parsed.data.reason)) };
  });

  app.post('/:id/resume', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    return { ticket: serializeTicket(await resumeTicket(id, actorOf(request))) };
  });

  app.post('/:id/resolve', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = z
      .object({
        rcaSummary: z.string().optional().nullable(),
        actionTaken: z.string().optional().nullable(),
        rootCauseCategory: z.string().optional().nullable(),
        complexityWeight: z.number().int().optional(),
      })
      .safeParse(request.body ?? {});
    if (!parsed.success) throw badRequest('Invalid resolve data');
    return { ticket: serializeTicket(await resolveTicket(id, actorOf(request), parsed.data)) };
  });

  app.post('/:id/close', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    return { ticket: serializeTicket(await closeTicket(id, actorOf(request))) };
  });

  app.post('/:id/reopen', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = z.object({ reason: z.string().optional() }).safeParse(request.body ?? {});
    return { ticket: serializeTicket(await reopenTicket(id, actorOf(request), parsed.success ? parsed.data.reason : undefined)) };
  });

  app.post('/:id/approve', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = z
      .object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().optional() })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid approval decision');
    return {
      ticket: serializeTicket(await decideApproval(id, actorOf(request), parsed.data.decision, parsed.data.note)),
    };
  });

  app.post('/:id/weight', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = z
      .object({ weight: z.number().int(), reason: z.string().optional() })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid weight');
    return {
      ticket: serializeTicket(await overrideWeight(id, actorOf(request), parsed.data.weight, parsed.data.reason)),
    };
  });

  app.patch('/:id/details', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = z
      .object({
        priority: priorityEnum.optional(),
        customerServiceId: z.string().max(120).nullable().optional(),
        workOrderNumber: z.string().max(120).nullable().optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid ticket details');
    return {
      ticket: serializeTicket(await updateTicketDetails(id, actorOf(request), parsed.data)),
    };
  });

  app.put('/:id/workers', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = z.object({ userIds: z.array(z.string()).max(20) }).safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid workers');
    const ticket = await setTicketWorkers(id, actorOf(request), parsed.data.userIds);
    if (!ticket) throw notFound('Ticket not found');
    return { ticket: serializeTicket(ticket) };
  });
}
