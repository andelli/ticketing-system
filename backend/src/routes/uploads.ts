import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { saveUpload } from '../lib/files.js';
import { badRequest } from '../lib/errors.js';

const looksLikeImage = (mime: string) => mime.startsWith('image/');

export async function uploadRoutes(app: FastifyInstance) {
  app.post('/', { preHandler: [app.authenticate] }, async (request) => {
    const data = await request.file();
    if (!data) throw badRequest('File not found');
    const buffer = await data.toBuffer();
    if (buffer.length === 0) throw badRequest('File is empty');
    if (buffer.length > app.maxUploadBytes) throw badRequest('File size exceeds the 25MB limit');

    const stored = await saveUpload(buffer, data.filename, data.mimetype);
    const attachment = await prisma.attachment.create({
      data: {
        ...stored,
        uploadedById: request.user.sub,
      },
    });
    return { attachment: { ...attachment, isImage: looksLikeImage(attachment.mimeType) } };
  });

  // Public attachment upload for external ISR requesters (image/pdf only)
  app.post('/public', async (request) => {
    const data = await request.file();
    if (!data) throw badRequest('File not found');
    const allowed =
      data.mimetype.startsWith('image/') ||
      ['application/pdf', 'text/plain', 'text/csv'].includes(data.mimetype);
    if (!allowed) throw badRequest('File type is not allowed');
    const buffer = await data.toBuffer();
    if (buffer.length === 0) throw badRequest('File is empty');
    if (buffer.length > app.maxUploadBytes) throw badRequest('File size exceeds the 25MB limit');
    const stored = await saveUpload(buffer, data.filename, data.mimetype);
    const attachment = await prisma.attachment.create({ data: stored });
    return { attachment: { ...attachment, isImage: looksLikeImage(attachment.mimeType) } };
  });
}
