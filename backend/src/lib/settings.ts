import { prisma } from '../prisma.js';

export async function getSetting(key: string): Promise<string | null> {
  const s = await prisma.setting.findUnique({ where: { key } });
  return s?.value ?? null;
}

export async function setSetting(key: string, value: string) {
  return prisma.setting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

export async function getAllSettings(): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export const DEFAULT_SETTINGS: Record<string, string> = {
  ticket_id_format: 'NOC-{CAT}-{YYYY}{MM}-{SEQ:4}',
  org_name: 'IP Core Ticketing System',
  webhook_url: '',
};
