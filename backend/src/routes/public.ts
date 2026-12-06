import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { badRequest, notFound } from '../lib/errors.js';
import { createTicket, serializeTicket } from '../services/tickets.js';

const isrSchema = z.object({
  requesterName: z.string().min(2),
  requesterDivision: z.string().min(1),
  requesterEmail: z.string().min(3),
  title: z.string().min(3),
  description: z.string().min(3),
  serviceId: z.string().optional().nullable(),
  workOrderNumber: z.string().optional().nullable(),
  circuitId: z.string().optional().nullable(),
  attachmentIds: z.array(z.string()).optional(),
});

export async function publicRoutes(app: FastifyInstance) {
  app.post('/isr', async (request, reply) => {
    const parsed = isrSchema.safeParse(request.body);
    if (!parsed.success) {
      throw badRequest('Incomplete request data', parsed.error.flatten());
    }
    const data = parsed.data;
    if (!data.serviceId?.trim() && !data.workOrderNumber?.trim()) {
      throw badRequest('Provide at least one: Service ID or Work Order Number');
    }
    const ticket = await createTicket(
      {
        category: 'ISR',
        priority: 'P3',
        title: data.title,
        description: data.description,
        requesterName: data.requesterName,
        requesterDivision: data.requesterDivision,
        requesterEmail: data.requesterEmail,
        customerServiceId: data.serviceId?.trim() || null,
        workOrderNumber: data.workOrderNumber?.trim() || null,
        circuitId: data.circuitId ?? null,
        attachmentIds: data.attachmentIds,
        isExternalRequest: true,
        channel: 'PUBLIC_PORTAL',
      },
      null,
    );
    reply.code(201);
    return {
      ticket: {
        ticketId: ticket.ticketId,
        status: ticket.status,
        approvalStatus: ticket.approvalStatus,
        title: ticket.title,
        createdAt: ticket.createdAt,
      },
    };
  });

  app.get('/track/:ticketId', async (request) => {
    const { ticketId } = request.params as { ticketId: string };
    const ticket = await prisma.ticket.findUnique({
      where: { ticketId },
      include: {
        workers: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: 'asc' },
        },
        worklogs: {
          where: { isPublicUpdate: true },
          orderBy: { createdAt: 'asc' },
          include: { attachments: true },
        },
        attachments: { where: { worklogId: null } },
      },
    });
    if (!ticket) throw notFound('Ticket not found');

    return {
      ticketId: ticket.ticketId,
      title: ticket.title,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      approvalStatus: ticket.approvalStatus,
      assignedEngineer: ticket.workers.map((w) => w.user.name).join(', ') || null,
      requesterDivision: ticket.requesterDivision,
      createdAt: ticket.createdAt,
      acknowledgedAt: ticket.acknowledgedAt,
      resolvedAt: ticket.resolvedAt,
      closedAt: ticket.closedAt,
      slaTargetMinutes: Math.round(ticket.slaTargetSeconds / 60),
      attachments: ticket.attachments.map((a) => ({ filename: a.filename, url: a.url, mimeType: a.mimeType })),
      updates: ticket.worklogs.map((w) => ({
        author: w.authorName,
        body: w.body,
        createdAt: w.createdAt,
        attachments: w.attachments.map((a) => ({ filename: a.filename, url: a.url, mimeType: a.mimeType })),
      })),
    };
  });

  app.get('/track-meta/:ticketId', async (request) => {
    const { ticketId } = request.params as { ticketId: string };
    const ticket = await prisma.ticket.findUnique({ where: { ticketId } });
    if (!ticket) throw notFound('Ticket not found');
    return serializeTicket(ticket);
  });
}
