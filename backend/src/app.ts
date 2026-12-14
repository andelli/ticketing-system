import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import rateLimit from '@fastify/rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './env.js';
import { prisma } from './prisma.js';
import { HttpError, unauthorized, forbidden } from './lib/errors.js';
import { authRoutes } from './routes/auth.js';
import { publicRoutes } from './routes/public.js';
import { uploadRoutes } from './routes/uploads.js';
import { ticketRoutes } from './routes/tickets.js';
import { kpiRoutes } from './routes/kpi.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { overviewRoutes } from './routes/overview.js';
import { settingsRoutes } from './routes/settings.js';
import { categoryRoutes } from './routes/categories.js';
import { userRoutes } from './routes/users.js';
import { eventRoutes } from './routes/events.js';
import { sseClientCount } from './lib/events.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.APP_ENV === 'production'
        ? true
        : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } },
    bodyLimit: 5 * 1024 * 1024,
    trustProxy: true,
  });

  const uploadDir = path.resolve(env.UPLOAD_DIR);
  fs.mkdirSync(uploadDir, { recursive: true });

  const corsOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
  const wildcardCors = env.CORS_ORIGIN.trim() === '*';
  await app.register(cors, {
    origin: wildcardCors ? '*' : corsOrigins,
    credentials: !wildcardCors,
  });

  await app.register(helmet, {
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  await app.register(rateLimit, {
    global: false,
    max: 300,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({ error: 'Too many requests, please slow down' }),
  });

  await app.register(jwt, { secret: env.JWT_SECRET });

  await app.register(multipart, {
    limits: { fileSize: env.MAX_UPLOAD_BYTES, files: 6 },
  });

  await app.register(fastifyStatic, {
    root: uploadDir,
    prefix: '/uploads/',
    decorateReply: false,
    setHeaders(res, filePath) {
      res.header('X-Content-Type-Options', 'nosniff');
      const ext = path.extname(filePath).toLowerCase();
      if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
        res.header('Content-Disposition', 'attachment');
      }
    },
  });

  app.decorate('maxUploadBytes', env.MAX_UPLOAD_BYTES);

  app.decorate('authenticate', async (request) => {
    const header = request.headers.authorization;
    let token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) {
      const q = request.query as Record<string, unknown>;
      if (typeof q?.token === 'string') token = q.token;
    }
    if (!token) throw unauthorized('Token not found');
    let userId: string;
    try {
      const payload = app.jwt.verify(token) as { sub: string };
      userId = payload.sub;
    } catch {
      throw unauthorized('Session is invalid or expired');
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, active: true, lastActiveAt: true },
    });
    if (!dbUser || !dbUser.active) throw unauthorized('Account is inactive or not found');

    request.user = {
      sub: dbUser.id,
      role: dbUser.role,
      name: dbUser.name,
      email: dbUser.email,
    };

    // Record activity at most once per minute to keep the manager "last active"
    // view fresh without a write on every request.
    if (!dbUser.lastActiveAt || Date.now() - dbUser.lastActiveAt.getTime() > 60_000) {
      void prisma.user
        .update({ where: { id: dbUser.id }, data: { lastActiveAt: new Date() } })
        .catch(() => {});
    }
  });

  app.decorate('requireManager', async (request) => {
    if (request.user?.role !== 'MANAGER') throw forbidden('MANAGER access only');
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.status).send({ error: error.message, details: error.details });
    }
    const e = error as { statusCode?: number; code?: string; message?: string };
    if (e.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.code(413).send({ error: 'File size exceeds the limit' });
    }
    if (e.statusCode && e.statusCode < 500) {
      return reply.code(e.statusCode).send({ error: e.message || 'Invalid request' });
    }
    app.log.error(error);
    return reply.code(500).send({ error: 'Internal server error' });
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ error: 'Endpoint not found' });
  });

  app.get('/api/health', async () => ({
    status: 'ok',
    env: env.APP_ENV,
    time: new Date().toISOString(),
    sseClients: sseClientCount(),
  }));

  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(publicRoutes, { prefix: '/api/public' });
  await app.register(uploadRoutes, { prefix: '/api/uploads' });
  await app.register(ticketRoutes, { prefix: '/api/tickets' });
  await app.register(kpiRoutes, { prefix: '/api/kpi' });
  await app.register(dashboardRoutes, { prefix: '/api/dashboard' });
  await app.register(overviewRoutes, { prefix: '/api/overview' });
  await app.register(settingsRoutes, { prefix: '/api/settings' });
  await app.register(categoryRoutes, { prefix: '/api/categories' });
  await app.register(userRoutes, { prefix: '/api/users' });
  await app.register(eventRoutes, { prefix: '/api' });

  return app;
}
