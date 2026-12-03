import type { FastifyInstance } from 'fastify';
import { computeKpis, parseRange } from '../services/kpi.js';
import { exportKpi } from '../services/export.js';
import { badRequest } from '../lib/errors.js';

export async function kpiRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const q = request.query as { date_from?: string; date_to?: string };
    let range;
    try {
      range = parseRange(q.date_from, q.date_to);
    } catch {
      throw badRequest('Rentang tanggal tidak valid');
    }
    return computeKpis(range);
  });

  app.get('/export', { preHandler: [app.authenticate, app.requireManager] }, async (request, reply) => {
    const q = request.query as { date_from?: string; date_to?: string; format?: string };
    const format = q.format === 'csv' ? 'csv' : 'xlsx';
    let range;
    try {
      range = parseRange(q.date_from, q.date_to);
    } catch {
      throw badRequest('Rentang tanggal tidak valid');
    }
    const kpi = await computeKpis(range);
    const { buffer, contentType } = await exportKpi(kpi, format);
    const filename = `staff_kpi_${new Date().toISOString().slice(0, 10)}.${format}`;
    reply.header('Content-Type', contentType);
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return reply.send(buffer);
  });
}
