import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { env, demoEnabled } from '../env.js';
import { badRequest, unauthorized } from '../lib/errors.js';
import { writeAudit } from '../lib/audit.js';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const publicUser = (u: {
  id: string;
  name: string;
  email: string;
  role: string;
  title: string | null;
  division: string | null;
}) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  title: u.title,
  division: u.division,
});

export async function authRoutes(app: FastifyInstance) {
  app.post('/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid email / password');
    const { email, password } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.active) throw unauthorized('Invalid credentials');
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw unauthorized('Invalid credentials');
    const now = new Date();
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now, lastActiveAt: now },
    });
    const token = app.jwt.sign(
      { sub: user.id, role: user.role, name: user.name, email: user.email },
      { expiresIn: env.JWT_EXPIRES },
    );
    return { token, user: publicUser(user) };
  });

  app.post(
    '/change-password',
    { preHandler: [app.authenticate], config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request) => {
      const parsed = z
        .object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) })
        .safeParse(request.body);
      if (!parsed.success) throw badRequest('New password must be at least 8 characters');

      const user = await prisma.user.findUnique({ where: { id: request.user.sub } });
      if (!user || !user.active) throw unauthorized();
      const ok = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
      if (!ok) throw badRequest('Current password is incorrect');
      if (parsed.data.currentPassword === parsed.data.newPassword) {
        throw badRequest('New password must be different from the current password');
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 10) },
      });
      await writeAudit(prisma, {
        userId: user.id,
        userName: user.name,
        action: 'PASSWORD_CHANGED',
        field: 'user',
        metadata: { selfService: true },
      });
      return { ok: true };
    },
  );

  app.get('/me', { preHandler: [app.authenticate] }, async (request) => {
    const user = await prisma.user.findUnique({ where: { id: request.user.sub } });
    if (!user) throw unauthorized();
    return { user: publicUser(user) };
  });

  app.get('/demo-users', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async () => {
    if (!demoEnabled) return { enabled: false, users: [] };
    const users = await prisma.user.findMany({
      where: { active: true },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, email: true, role: true, title: true, division: true },
    });
    return { enabled: true, password: 'Demo123!', users: users.map(publicUser) };
  });

  app.post('/demo-login', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request) => {
    if (!demoEnabled) throw unauthorized('Demo login is disabled');
    const body = z.object({ email: z.string().email() }).safeParse(request.body);
    if (!body.success) throw badRequest('Invalid email');
    const user = await prisma.user.findUnique({ where: { email: body.data.email.toLowerCase() } });
    if (!user || !user.active) throw unauthorized('Demo user not found');
    const now = new Date();
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now, lastActiveAt: now },
    });
    const token = app.jwt.sign(
      { sub: user.id, role: user.role, name: user.name, email: user.email },
      { expiresIn: env.JWT_EXPIRES },
    );
    return { token, user: publicUser(user) };
  });

  app.get('/engineers', { preHandler: [app.authenticate] }, async () => {
    const users = await prisma.user.findMany({
      where: { role: 'ENGINEER', active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, email: true, role: true, title: true, division: true },
    });
    return { engineers: users.map(publicUser) };
  });

  app.get('/staff', { preHandler: [app.authenticate] }, async () => {
    const users = await prisma.user.findMany({
      where: { active: true, role: { in: ['ENGINEER', 'MANAGER'] } },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, email: true, role: true, title: true, division: true },
    });
    return { staff: users.map(publicUser) };
  });
}
