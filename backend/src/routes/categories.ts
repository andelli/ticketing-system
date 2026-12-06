import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { badRequest, notFound } from '../lib/errors.js';
import { writeAudit } from '../lib/audit.js';

export const CATEGORY_COLORS = [
  'slate',
  'gray',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
] as const;

const colorEnum = z.enum(CATEGORY_COLORS);
const codeSchema = z
  .string()
  .trim()
  .min(2)
  .max(12)
  .regex(/^[A-Z0-9]+$/, 'Code may only contain uppercase letters and numbers');

const createSchema = z.object({
  code: codeSchema,
  name: z.string().trim().min(2).max(60),
  color: colorEnum.default('blue'),
  description: z.string().trim().max(200).optional().nullable(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  requiresApproval: z.boolean().optional(),
  requiresReference: z.boolean().optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  color: colorEnum.optional(),
  description: z.string().trim().max(200).optional().nullable(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  requiresApproval: z.boolean().optional(),
  requiresReference: z.boolean().optional(),
});

export async function categoryRoutes(app: FastifyInstance) {
  app.get('/', async () => {
    const categories = await prisma.ticketCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return { categories, colors: CATEGORY_COLORS };
  });

  app.post('/', { preHandler: [app.authenticate, app.requireManager] }, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid category data', parsed.error.flatten());
    const data = parsed.data;
    const code = data.code.toUpperCase();
    if (code === 'ALL') throw badRequest('Code ALL is reserved for the "All" filter');

    const existing = await prisma.ticketCategory.findUnique({ where: { code } });
    if (existing) throw badRequest('Category code is already in use');

    const category = await prisma.ticketCategory.create({
      data: {
        code,
        name: data.name,
        color: data.color,
        description: data.description ?? null,
        active: data.active ?? true,
        sortOrder: data.sortOrder ?? 0,
        requiresApproval: data.requiresApproval ?? false,
        requiresReference: data.requiresReference ?? false,
      },
    });

    await writeAudit(prisma, {
      userId: request.user.sub,
      userName: request.user.name,
      action: 'CATEGORY_CREATED',
      field: 'category',
      newValue: category.code,
      metadata: { name: category.name, color: category.color },
    });

    reply.code(201);
    return { category };
  });

  app.put('/:code', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const { code } = request.params as { code: string };
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid category data', parsed.error.flatten());

    const target = await prisma.ticketCategory.findUnique({ where: { code } });
    if (!target) throw notFound('Category not found');

    const category = await prisma.ticketCategory.update({
      where: { code },
      data: {
        ...(parsed.data.name !== undefined && { name: parsed.data.name }),
        ...(parsed.data.color !== undefined && { color: parsed.data.color }),
        ...(parsed.data.description !== undefined && { description: parsed.data.description }),
        ...(parsed.data.active !== undefined && { active: parsed.data.active }),
        ...(parsed.data.sortOrder !== undefined && { sortOrder: parsed.data.sortOrder }),
        ...(parsed.data.requiresApproval !== undefined && { requiresApproval: parsed.data.requiresApproval }),
        ...(parsed.data.requiresReference !== undefined && { requiresReference: parsed.data.requiresReference }),
      },
    });

    await writeAudit(prisma, {
      userId: request.user.sub,
      userName: request.user.name,
      action: 'CATEGORY_UPDATED',
      field: 'category',
      oldValue: target.code,
      newValue: category.code,
      metadata: { name: category.name, active: category.active, color: category.color },
    });

    return { category };
  });

  app.delete('/:code', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const { code } = request.params as { code: string };
    const target = await prisma.ticketCategory.findUnique({ where: { code } });
    if (!target) throw notFound('Category not found');

    const used = await prisma.ticket.count({ where: { category: code } });
    if (used > 0) throw badRequest(`Category is still used by ${used} tickets — deactivate it instead`);

    await prisma.ticketCategory.delete({ where: { code } });
    await writeAudit(prisma, {
      userId: request.user.sub,
      userName: request.user.name,
      action: 'CATEGORY_DELETED',
      field: 'category',
      oldValue: code,
      metadata: { name: target.name },
    });
    return { ok: true };
  });
}
