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

export const DEFAULT_DIVISIONS = [
  'NOC IP Core',
  'Direktorat Operasional',
  'Direktorat Infrastruktur',
  'Direktorat Komersil',
  'Direktorat Technical',
];

export const DEFAULT_ROLE_LABELS = {
  ENGINEER: 'ENGINEER · NOC Staff',
  MANAGER: 'MANAGER · IP Core Lead',
};

export const DEFAULT_SETTINGS: Record<string, string> = {
  ticket_id_format: 'NOC-{CAT}-{YYYY}{MM}-{SEQ:4}',
  org_name: 'TAC RapidNet',
  webhook_url: '',
  divisions: JSON.stringify(DEFAULT_DIVISIONS),
  role_labels: JSON.stringify(DEFAULT_ROLE_LABELS),
};
