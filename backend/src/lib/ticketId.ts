import { randomUUID } from 'node:crypto';
import { prisma } from '../prisma.js';

export const DEFAULT_TICKET_ID_FORMAT = 'NOC-{CAT}-{YYYY}{MM}-{SEQ:4}';

export function getTicketIdFormatFromEnvOrSetting(format: string | null | undefined): string {
  return format && format.trim().length > 0 ? format.trim() : DEFAULT_TICKET_ID_FORMAT;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

interface RenderContext {
  category: string;
  date: Date;
  seq: number;
}

export function renderTicketId(format: string, ctx: RenderContext): string {
  return format.replace(/\{([A-Z]+)(?::(\d+))?\}/g, (_m, token: string, width?: string) => {
    switch (token) {
      case 'CAT':
        return ctx.category.toUpperCase();
      case 'YYYY':
        return String(ctx.date.getFullYear());
      case 'YY':
        return String(ctx.date.getFullYear()).slice(-2);
      case 'MM':
        return pad(ctx.date.getMonth() + 1);
      case 'DD':
        return pad(ctx.date.getDate());
      case 'SEQ': {
        const w = width ? parseInt(width, 10) : 1;
        return String(ctx.seq).padStart(w, '0');
      }
      default:
        return `{${token}}`;
    }
  });
}

export interface SequenceParts {
  prefix: string;
  period: string;
}

export function getSequenceParts(format: string, date: Date, category = ''): SequenceParts {
  const seqIndex = format.indexOf('{SEQ');
  const rawPrefix = seqIndex >= 0 ? format.slice(0, seqIndex) : format;
  const prefix = renderTicketId(rawPrefix, { category, date, seq: 0 });
  const tokensUsed = (format.match(/\{(YYYY|YY|MM|DD)\}/g) || []).join('');
  const period = tokensUsed
    .replace('{YYYY}', String(date.getFullYear()))
    .replace('{YY}', String(date.getFullYear()).slice(-2))
    .replace('{MM}', pad(date.getMonth() + 1))
    .replace('{DD}', pad(date.getDate()));
  return { prefix, period: period || 'ALL' };
}

// Atomic, thread-safe sequence increment using PostgreSQL upsert.
export async function nextSequence(prefix: string, period: string): Promise<number> {
  const id = randomUUID();
  const rows = await prisma.$queryRaw<{ value: number }[]>`
    INSERT INTO "TicketSequence" ("id", "prefix", "period", "value")
    VALUES (${id}, ${prefix}, ${period}, 1)
    ON CONFLICT ("prefix", "period")
    DO UPDATE SET "value" = "TicketSequence"."value" + 1
    RETURNING "value";
  `;
  return Number(rows[0]?.value ?? 1);
}

export async function generateTicketId(
  category: string,
  format: string,
  date: Date = new Date(),
): Promise<string> {
  const { prefix, period } = getSequenceParts(format, date, category);
  const seq = await nextSequence(prefix, period);
  return renderTicketId(format, { category, date, seq });
}

export async function getTicketIdFormat(): Promise<string> {
  const setting = await prisma.setting.findUnique({ where: { key: 'ticket_id_format' } });
  return getTicketIdFormatFromEnvOrSetting(setting?.value ?? null);
}
