import type { FastifyRequest } from 'fastify';
import { ApiError, badRequest } from './errors.js';

export interface Upload {
  fields: Record<string, string>;
  file: { buffer: Buffer; filename: string; mimetype: string } | null;
}

/**
 * Reads a multipart/form-data body: text fields and at most one file. The size limit is enforced
 * while streaming (@fastify/multipart), so an oversized upload is cut off, not buffered whole.
 */
export async function readUpload(req: FastifyRequest, maxBytes: number): Promise<Upload> {
  if (!req.isMultipart()) throw badRequest('Send multipart/form-data');
  const out: Upload = { fields: {}, file: null };
  try {
    for await (const part of req.parts({ limits: { fileSize: maxBytes, files: 1, fields: 30 } })) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        out.file = { buffer, filename: part.filename, mimetype: part.mimetype };
      } else out.fields[part.fieldname] = String(part.value ?? '');
    }
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE')
      throw new ApiError(
        413,
        'too_large',
        `The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`,
      );
    throw e;
  }
  return out;
}

/** A PDF by its first bytes, whatever the browser called it. */
export function requirePdf(file: Upload['file']): Buffer {
  if (!file) throw badRequest('Attach a PDF file');
  if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-')
    throw badRequest('The file is not a PDF');
  return file.buffer;
}
