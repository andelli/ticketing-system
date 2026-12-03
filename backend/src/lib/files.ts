import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { env } from '../env.js';

const MIME_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/octet-stream': '.bin',
};

const ALLOWED_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.pdf', '.txt', '.log', '.pcap', '.cfg', '.csv', '.bin',
]);

function safeExt(filename: string, mimeType: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ALLOWED_EXT.has(ext)) return ext;
  return MIME_EXT[mimeType] || '.bin';
}

export interface StoredFile {
  filename: string;
  storedName: string;
  mimeType: string;
  size: number;
  url: string;
}

export async function saveUpload(buffer: Buffer, filename: string, mimeType: string): Promise<StoredFile> {
  const dir = path.resolve(env.UPLOAD_DIR);
  await fs.mkdir(dir, { recursive: true });
  const ext = safeExt(filename, mimeType);
  const storedName = `${randomUUID()}${ext}`;
  await fs.writeFile(path.join(dir, storedName), buffer);
  return {
    filename: filename || storedName,
    storedName,
    mimeType: mimeType || 'application/octet-stream',
    size: buffer.length,
    url: `/uploads/${storedName}`,
  };
}

export async function removeStoredFile(storedName: string) {
  try {
    await fs.unlink(path.join(path.resolve(env.UPLOAD_DIR), storedName));
  } catch {
    // ignore
  }
}
