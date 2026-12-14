import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { saveUpload, contentMatchesMime } from '../lib/files.js';
import { badRequest } from '../lib/errors.js';

const looksLikeImage = (mime: string) => mime.startsWith('image/');

export async function uploadRoutes(app: FastifyInstance) {
  app.post('/', { preHandler: [app.authenticate], config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) => {
    const data = await request.file();
    if (!data) throw badRequest('File not found');
    const buffer = await data.toBuffer();
    if (buffer.length === 0) throw badRequest('File is empty');
    if (buffer.length > app.maxUploadBytes) throw badRequest('File size exceeds the 25MB limit');
    if (!contentMatchesMime(buffer, data.mimetype)) throw badRequest('File content does not match its declared type');

    const stored = await saveUpload(buffer, data.filename, data.mimetype);
    const attachment = await prisma.attachment.create({
      data: {
        ...stored,
        uploadedById: request.user.sub,
      },
    });
    return { attachment: { ...attachment, isImage: looksLikeImage(attachment.mimeType) } };
  });

  // Public attachment upload for external ISR requesters (image/pdf/text only)
  app.post('/public', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    const data = await request.file();
    if (!data) throw badRequest('File not found');
    const allowed =
      ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(data.mimetype) ||
      ['application/pdf', 'text/plain', 'text/csv'].includes(data.mimetype);
    if (!allowed) throw badRequest('File type is not allowed');
    const buffer = await data.toBuffer();
    if (buffer.length === 0) throw badRequest('File is empty');
    if (buffer.length > app.maxUploadBytes) throw badRequest('File size exceeds the 25MB limit');
    if (!contentMatchesMime(buffer, data.mimetype)) throw badRequest('File content does not match its declared type');
    const stored = await saveUpload(buffer, data.filename, data.mimetype);
    const attachment = await prisma.attachment.create({ data: stored });
    return { attachment: { ...attachment, isImage: looksLikeImage(attachment.mimeType) } };
  });
}
