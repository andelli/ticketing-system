import type { FastifyInstance } from 'fastify';
import { getOverview } from '../services/overview.js';

export async function overviewRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: [app.authenticate] }, async (request) => {
    return getOverview(request.user.sub, request.user.role);
  });
}
