import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { addSseClient, removeSseClient, sseClientCount } from '../lib/events.js';
import { unauthorized } from '../lib/errors.js';

export async function eventRoutes(app: FastifyInstance) {
  app.get('/events', async (request, reply) => {
    const token = (request.query as { token?: string }).token;
    if (!token) throw unauthorized('Token is required');
    let payload: { sub: string };
    try {
      payload = app.jwt.verify(token) as { sub: string };
    } catch {
      throw unauthorized('Invalid token');
    }

    // Re-check the user against the DB so deactivation / role changes apply
    // immediately, instead of trusting stale JWT claims.
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, active: true },
    });
    if (!dbUser || !dbUser.active) throw unauthorized('Account is inactive or not found');

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write(`: connected (${new Date().toISOString()})\n\n`);

    const id = addSseClient(reply.raw, { role: dbUser.role, userId: dbUser.id });
    const ping = setInterval(() => {
      try {
        reply.raw.write(`: ping ${sseClientCount()}\n\n`);
      } catch {
        /* noop */
      }
    }, 25000);

    request.raw.on('close', () => {
      clearInterval(ping);
      removeSseClient(id);
      try {
        reply.raw.end();
      } catch {
        /* noop */
      }
    });
  });
}
