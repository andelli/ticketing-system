import type { FastifyInstance } from 'fastify';
import { getDashboard } from '../services/dashboard.js';

export async function dashboardRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: [app.authenticate, app.requireManager] }, async () => {
    return getDashboard();
  });
}
