import { prisma } from '../prisma.js';

export type WebhookEvent =
  | 'ticket.created.p1p2'
  | 'ticket.created.external_isr'
  | 'sla.breach_warning'
  | 'ticket.reopened';

const eventLabels: Record<WebhookEvent, string> = {
  'ticket.created.p1p2': 'P1/P2 Ticket Baru',
  'ticket.created.external_isr': 'ISR Eksternal Baru',
  'sla.breach_warning': 'Peringatan SLA (15 menit)',
  'ticket.reopened': 'Tiket Dibuka Ulang',
};

export async function sendWebhook(event: WebhookEvent, payload: Record<string, unknown>) {
  const setting = await prisma.setting.findUnique({ where: { key: 'webhook_url' } });
  const url = setting?.value?.trim();
  if (!url) return;

  const body = {
    event,
    label: eventLabels[event],
    timestamp: new Date().toISOString(),
    text: `[${eventLabels[event]}] ${payload.ticketId ?? ''} ${payload.title ?? ''}`.trim(),
    payload,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
  } catch {
    // Webhook failure must never break the request flow.
  }
}
