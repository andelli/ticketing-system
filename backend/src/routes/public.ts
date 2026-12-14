import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { badRequest, notFound } from '../lib/errors.js';
import { createTicket } from '../services/tickets.js';
import {
  getAllSettings,
  DEFAULT_SETTINGS,
  DEFAULT_DIVISIONS,
  DEFAULT_ROLE_LABELS,
} from '../lib/settings.js';

function parseDivisions(raw?: string): string[] {
  try {
    const v = JSON.parse(raw ?? '');
    if (Array.isArray(v) && v.length) {
      return v
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim());
    }
  } catch {
    /* fall through */
  }
  return DEFAULT_DIVISIONS;
}

function parseRoleLabels(raw?: string): { ENGINEER: string; MANAGER: string } {
  try {
    const v = JSON.parse(raw ?? '') as Record<string, unknown>;
    return {
      ENGINEER:
        typeof v.ENGINEER === 'string' && v.ENGINEER.trim() ? v.ENGINEER.trim() : DEFAULT_ROLE_LABELS.ENGINEER,
      MANAGER: typeof v.MANAGER === 'string' && v.MANAGER.trim() ? v.MANAGER.trim() : DEFAULT_ROLE_LABELS.MANAGER,
    };
  } catch {
    return { ...DEFAULT_ROLE_LABELS };
  }
}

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
  app.get('/settings', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async () => {
    const merged = { ...DEFAULT_SETTINGS, ...(await getAllSettings()) };
    return {
      org_name: merged.org_name?.trim() || DEFAULT_SETTINGS.org_name,
      divisions: parseDivisions(merged.divisions),
      role_labels: parseRoleLabels(merged.role_labels),
    };
  });

  app.post('/isr', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (request, reply) => {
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

  app.get('/track/:ticketId', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) => {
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
      },
    });
    // Public tracking is only for externally submitted requests. Internal tickets
    // must not be enumerable through predictable ticket IDs.
    if (!ticket || !ticket.isExternalRequest) throw notFound('Ticket not found');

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
      updates: ticket.worklogs.map((w) => ({
        author: w.authorName,
        body: w.body,
        createdAt: w.createdAt,
        attachments: w.attachments.map((a) => ({ filename: a.filename, url: a.url, mimeType: a.mimeType })),
      })),
    };
  });
}
