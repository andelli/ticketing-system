import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '../prisma.js';
import { badRequest, notFound } from '../lib/errors.js';
import { writeAudit } from '../lib/audit.js';

const roleEnum = z.enum(['ENGINEER', 'MANAGER']);

const createSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: roleEnum,
  division: z.string().optional().nullable(),
  active: z.boolean().optional(),
});

const updateSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional().or(z.literal('')),
  role: roleEnum.optional(),
  division: z.string().optional().nullable(),
  active: z.boolean().optional(),
});

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  division: true,
  active: true,
  createdAt: true,
  _count: { select: { assignedTickets: true } },
} satisfies Prisma.UserSelect;

export async function userRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const q = request.query as { search?: string; role?: string; active?: string };
    const where: Prisma.UserWhereInput = {};
    if (q.search?.trim()) {
      const term = q.search.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { division: { contains: term, mode: 'insensitive' } },
      ];
    }
    if (q.role === 'ENGINEER' || q.role === 'MANAGER') where.role = q.role;
    if (q.active === 'true' || q.active === 'false') where.active = q.active === 'true';

    const users = await prisma.user.findMany({
      where,
      select: userSelect,
      orderBy: [{ role: 'desc' }, { name: 'asc' }],
    });
    return { users };
  });

  app.post('/', { preHandler: [app.authenticate, app.requireManager] }, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest('Data user tidak valid', parsed.error.flatten());
    const data = parsed.data;
    const email = data.email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw badRequest('Email sudah terdaftar');

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        name: data.name.trim(),
        email,
        passwordHash,
        role: data.role,
        division: data.division?.trim() || null,
        active: data.active ?? true,
      },
      select: userSelect,
    });

    await writeAudit(prisma, {
      userId: request.user.sub,
      userName: request.user.name,
      action: 'USER_CREATED',
      field: 'user',
      newValue: user.email,
      metadata: { role: user.role, division: user.division },
    });

    reply.code(201);
    return { user };
  });

  app.put('/:id', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest('Data user tidak valid', parsed.error.flatten());
    const payload = parsed.data;

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw notFound('User tidak ditemukan');

    const isSelf = target.id === request.user.sub;
    if (isSelf && payload.active === false) throw badRequest('Tidak dapat menonaktifkan akun sendiri');
    if (isSelf && payload.role && payload.role !== 'MANAGER') {
      throw badRequest('Tidak dapat menurunkan role akun sendiri');
    }

    const losingManager =
      target.role === 'MANAGER' &&
      target.active &&
      ((payload.role && payload.role !== 'MANAGER') || payload.active === false);
    if (losingManager) {
      const otherManagers = await prisma.user.count({
        where: { role: 'MANAGER', active: true, id: { not: target.id } },
      });
      if (otherManagers === 0) throw badRequest('Minimal harus ada satu MANAGER aktif');
    }

    let email = target.email;
    if (payload.email) {
      email = payload.email.toLowerCase();
      if (email !== target.email) {
        const exists = await prisma.user.findUnique({ where: { email } });
        if (exists) throw badRequest('Email sudah terdaftar');
      }
    }

    const data: Prisma.UserUpdateInput = {};
    if (payload.name !== undefined) data.name = payload.name.trim();
    if (payload.email !== undefined) data.email = email;
    if (payload.role !== undefined) data.role = payload.role;
    if (payload.division !== undefined) data.division = payload.division?.trim() || null;
    if (payload.active !== undefined) data.active = payload.active;
    if (payload.password) data.passwordHash = await bcrypt.hash(payload.password, 10);

    const user = await prisma.user.update({ where: { id }, data, select: userSelect });

    await writeAudit(prisma, {
      userId: request.user.sub,
      userName: request.user.name,
      action: 'USER_UPDATED',
      field: 'user',
      oldValue: target.email,
      newValue: user.email,
      metadata: {
        role: user.role,
        active: user.active,
        roleChanged: payload.role !== undefined && payload.role !== target.role,
        passwordReset: !!payload.password,
      },
    });

    return { user };
  });
}
