import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql, type Db } from '@hl/db';
import type { Storage } from '@hl/storage';
import { ROLES } from '../auth/service.js';
import { one } from '../lib/db.js';
import { notFound } from '../lib/errors.js';
import { ErrorBody } from '../schemas/common.js';

/** Cover images are stored under this prefix, named `{slug}-{sha16}.{ext}`. */
export const COVER_PREFIX = 'covers/';
export const COVER_NAME = /^[a-z0-9-]+-[0-9a-f]{16}\.(jpg|png|webp)$/;
export const COVER_MAX_BYTES = 5 * 1024 * 1024;

/** The image type by its first bytes, whatever the browser called it. */
export function sniffImage(b: Buffer): { mime: string; ext: 'jpg' | 'png' | 'webp' } | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: 'image/png', ext: 'png' };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP')
    return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/** The path the API serves a stored cover at (used when no public file URL is configured). */
export const coverPath = (key: string) => `/v1/${key}`;

/**
 * Serves book covers from file storage, so covers work without a public bucket. Only a key that
 * is some book's current cover is served: never another stored file. A book that is not
 * published shows its cover to reviewers and admins only.
 */
export const coverRoutes: FastifyPluginAsync<{ db: Db; storage: Storage }> = async (
  app,
  { db, storage },
) => {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    '/covers/:name',
    {
      schema: {
        tags: ['library'],
        operationId: 'getBookCover',
        summary: 'A book’s cover image',
        params: z.object({ name: z.string().regex(COVER_NAME) }),
        response: { 404: ErrorBody },
      },
    },
    async (req, reply) => {
      const key = COVER_PREFIX + req.params.name;
      const b = await one<{ status: string }>(
        db,
        sql`select status from books where cover_r2_key = ${key} limit 1`,
      );
      const staff = req.user && ROLES.indexOf(req.user.role) >= ROLES.indexOf('reviewer');
      if (!b || (b.status !== 'published' && !staff)) throw notFound('Cover');
      const buf = await storage.get(key);
      if (!buf) throw notFound('Cover');
      const type = sniffImage(buf);
      if (!type) throw notFound('Cover');
      // The name carries a hash of the content, so the file never changes.
      reply.header(
        'cache-control',
        b.status === 'published' ? 'public, max-age=31536000, immutable' : 'private, no-store',
      );
      reply.header('x-content-type-options', 'nosniff');
      return reply.type(type.mime).send(buf as never);
    },
  );
};
