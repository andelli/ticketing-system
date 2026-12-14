import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { badRequest } from '../lib/errors.js';
import { getAllSettings, setSetting, DEFAULT_SETTINGS } from '../lib/settings.js';
import { getSlaTargets, DEFAULT_SLA_TARGETS, type SlaTargets } from '../lib/sla.js';
import { renderTicketId, DEFAULT_TICKET_ID_FORMAT } from '../lib/ticketId.js';
import { writeAudit } from '../lib/audit.js';

const FORMAT_TOKEN_RE = /^\{(CAT|YYYY|YY|MM|DD|SEQ(?::\d+)?)\}|[^{}]+$/;

function validateFormat(format: string): string[] {
  const tokens = format.match(/\{[^}]*\}/g) || [];
  const errors: string[] = [];
  for (const t of tokens) {
    if (!/^\{(CAT|YYYY|YY|MM|DD|SEQ(:\d+)?)\}$/.test(t)) errors.push(`Unknown token: ${t}`);
  }
  if (!format.includes('{CAT}')) errors.push('Format must include {CAT}');
  if (!format.includes('{SEQ')) errors.push('Format must include {SEQ:N}');
  if (/\{SEQ:0*\}/.test(format)) errors.push('SEQ width must be at least 1');
  void FORMAT_TOKEN_RE;
  return errors;
}

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: [app.authenticate, app.requireManager] }, async () => {
    const settings = await getAllSettings();
    const slaTargets = await getSlaTargets();
    return {
      settings: { ...DEFAULT_SETTINGS, ...settings },
      slaTargets,
      defaultSlaTargets: DEFAULT_SLA_TARGETS,
      defaultTicketIdFormat: DEFAULT_TICKET_ID_FORMAT,
    };
  });

  app.put('/', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const parsed = z
      .object({ settings: z.record(z.string(), z.string()) })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid settings payload');

    const ALLOWED_SETTINGS = new Set(['org_name', 'ticket_id_format', 'webhook_url', 'divisions', 'role_labels']);
    const entries = Object.entries(parsed.data.settings);
    if (entries.length > 10) throw badRequest('Too many settings in one request');
    for (const [key, value] of entries) {
      if (!ALLOWED_SETTINGS.has(key)) throw badRequest(`Unknown setting: ${key}`);
      if (value.length > 4096) throw badRequest(`Setting ${key} is too long`);
    }

    if (parsed.data.settings.ticket_id_format) {
      const errs = validateFormat(parsed.data.settings.ticket_id_format);
      if (errs.length) throw badRequest(errs.join('; '));
    }

    const next: Record<string, string> = { ...parsed.data.settings };

    if (next.divisions !== undefined) {
      let arr: unknown;
      try {
        arr = JSON.parse(next.divisions);
      } catch {
        throw badRequest('divisions must be a JSON array');
      }
      if (
        !Array.isArray(arr) ||
        arr.length === 0 ||
        arr.length > 50 ||
        !arr.every((d) => typeof d === 'string' && d.trim().length > 0 && d.trim().length <= 80)
      ) {
        throw badRequest('divisions must be a non-empty JSON array of strings (max 50, each max 80 chars)');
      }
      next.divisions = JSON.stringify([...new Set((arr as string[]).map((d) => d.trim()))]);
    }

    if (next.role_labels !== undefined) {
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(next.role_labels) as Record<string, unknown>;
      } catch {
        throw badRequest('role_labels must be a JSON object');
      }
      if (
        !obj ||
        typeof obj.ENGINEER !== 'string' ||
        typeof obj.MANAGER !== 'string' ||
        !obj.ENGINEER.trim() ||
        !obj.MANAGER.trim() ||
        obj.ENGINEER.trim().length > 80 ||
        obj.MANAGER.trim().length > 80
      ) {
        throw badRequest('role_labels must contain ENGINEER and MANAGER strings (max 80 chars)');
      }
      next.role_labels = JSON.stringify({ ENGINEER: obj.ENGINEER.trim(), MANAGER: obj.MANAGER.trim() });
    }

    for (const [key, value] of Object.entries(next)) {
      await setSetting(key, value);
    }
    await writeAudit(prisma, {
      userId: request.user.sub,
      userName: request.user.name,
      action: 'SETTINGS_UPDATED',
      metadata: { keys: Object.keys(parsed.data.settings) },
    });
    const settings = await getAllSettings();
    return { settings: { ...DEFAULT_SETTINGS, ...settings } };
  });

  app.put('/sla', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const parsed = z
      .object({
        P1: z.object({ mttaMinutes: z.number().positive(), targetMinutes: z.number().positive() }),
        P2: z.object({ mttaMinutes: z.number().positive(), targetMinutes: z.number().positive() }),
        P3: z.object({ mttaMinutes: z.number().positive(), targetMinutes: z.number().positive() }),
        P4: z.object({ mttaMinutes: z.number().positive(), targetMinutes: z.number().positive() }),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid SLA targets');
    await setSetting('sla_targets', JSON.stringify(parsed.data as SlaTargets));
    await writeAudit(prisma, {
      userId: request.user.sub,
      userName: request.user.name,
      action: 'SLA_TARGETS_UPDATED',
      metadata: parsed.data,
    });
    return { slaTargets: await getSlaTargets() };
  });

  app.post('/ticket-id-preview', { preHandler: [app.authenticate, app.requireManager] }, async (request) => {
    const parsed = z
      .object({ format: z.string().min(1), category: z.enum(['INC', 'ISR', 'CRQ', 'ACT']).default('INC') })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest('Invalid format');
    const errors = validateFormat(parsed.data.format);
    const preview = renderTicketId(parsed.data.format, {
      category: parsed.data.category,
      date: new Date(),
      seq: 1,
    });
    return { preview, errors, valid: errors.length === 0 };
  });
}
