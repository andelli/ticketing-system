import type { ServerResponse } from 'node:http';

interface Client {
  id: number;
  res: ServerResponse;
  role?: string;
  userId?: string;
}

let nextId = 1;
const clients = new Set<Client>();

export function addSseClient(res: ServerResponse, meta: { role?: string; userId?: string }): number {
  const id = nextId++;
  clients.add({ id, res, ...meta });
  return id;
}

export function removeSseClient(id: number) {
  for (const c of clients) {
    if (c.id === id) clients.delete(c);
  }
}

export function broadcast(type: string, payload: unknown = {}, opts?: { managerOnly?: boolean }) {
  const data = `event: ${type}\ndata: ${JSON.stringify({ type, at: new Date().toISOString(), payload })}\n\n`;
  for (const c of clients) {
    if (opts?.managerOnly && c.role !== 'MANAGER') continue;
    try {
      c.res.write(data);
    } catch {
      clients.delete(c);
    }
  }
}

export function sseClientCount(): number {
  return clients.size;
}
