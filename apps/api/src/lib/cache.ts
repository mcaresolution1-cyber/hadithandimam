import type { FastifyReply } from 'fastify';

/** Public, CDN-cacheable read. ETags are added by @fastify/etag. */
export function publicCache(reply: FastifyReply, opts: { maxAge?: number; sMaxAge?: number } = {}) {
  const maxAge = opts.maxAge ?? 300;
  const sMaxAge = opts.sMaxAge ?? 3600;
  reply.header(
    'cache-control',
    `public, max-age=${maxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=86400`,
  );
  reply.header('vary', 'Accept-Encoding');
}
