import type { FastifyInstance } from 'fastify';
import { addSseClient, removeSseClient, sseClientCount } from '../lib/events.js';
import { unauthorized } from '../lib/errors.js';

export async function eventRoutes(app: FastifyInstance) {
  app.get('/events', async (request, reply) => {
    const token = (request.query as { token?: string }).token;
    if (!token) throw unauthorized('Token dibutuhkan');
    let payload: { sub: string; role: string };
    try {
      payload = app.jwt.verify(token) as { sub: string; role: string };
    } catch {
      throw unauthorized('Token tidak valid');
    }

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write(`: connected (${new Date().toISOString()})\n\n`);

    const id = addSseClient(reply.raw, { role: payload.role, userId: payload.sub });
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
