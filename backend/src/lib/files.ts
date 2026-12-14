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

export function contentMatchesMime(buffer: Buffer, mimeType: string): boolean {
  const m = (mimeType || '').toLowerCase();
  switch (m) {
    case 'image/png':
      return buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    case 'image/jpeg':
      return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/webp':
      return buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
    case 'image/gif':
      return buffer.length > 6 && buffer.toString('ascii', 0, 4) === 'GIF8';
    case 'application/pdf':
      return buffer.length > 5 && buffer.toString('ascii', 0, 5) === '%PDF-';
    default:
      return true;
  }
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
