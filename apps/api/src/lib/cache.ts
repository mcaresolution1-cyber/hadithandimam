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

/**
 * Server-side cache for public read responses that are costly to compute (book detail counts
 * every translation in the book). Stored in Redis under a version number; any successful admin or
 * contributor write bumps the version, so a licence, publish or review change shows at once.
 * Without Redis, or when Redis fails, it computes every time.
 */
export interface ResponseCache {
  wrap<T>(key: string, ttlS: number, fn: () => Promise<T>): Promise<T>;
  invalidate(): Promise<void>;
}

type RedisLike = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', ttl: number): Promise<unknown>;
  incr(key: string): Promise<number>;
};

const VERSION_KEY = 'hl:rc:ver';

export function responseCache(redis?: RedisLike | null): ResponseCache {
  return {
    async wrap(key, ttlS, fn) {
      if (!redis) return fn();
      let full: string | null = null;
      try {
        const ver = (await redis.get(VERSION_KEY)) ?? '0';
        full = `hl:rc:${ver}:${key}`;
        const hit = await redis.get(full);
        if (hit) return JSON.parse(hit);
      } catch {
        full = null;
      }
      const value = await fn();
      if (full && value != null)
        void redis.set(full, JSON.stringify(value), 'EX', ttlS).catch(() => {});
      return value;
    },
    async invalidate() {
      await redis?.incr(VERSION_KEY).catch(() => 0);
    },
  };
}
