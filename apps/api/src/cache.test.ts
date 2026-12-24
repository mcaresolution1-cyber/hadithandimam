import { describe, expect, it } from 'vitest';
import { responseCache } from './lib/cache.js';

function fakeRedis() {
  const m = new Map<string, string>();
  return {
    m,
    get: async (k: string) => m.get(k) ?? null,
    set: async (k: string, v: string) => void m.set(k, v),
    incr: async (k: string) => {
      const n = Number(m.get(k) ?? 0) + 1;
      m.set(k, String(n));
      return n;
    },
  };
}

describe('response cache', () => {
  it('computes once, then serves the stored copy', async () => {
    const rc = responseCache(fakeRedis());
    let calls = 0;
    const fn = async () => ({ n: ++calls });
    expect(await rc.wrap('k', 60, fn)).toEqual({ n: 1 });
    await new Promise((r) => setTimeout(r, 0));
    expect(await rc.wrap('k', 60, fn)).toEqual({ n: 1 });
    expect(calls).toBe(1);
  });

  it('starts afresh after a write invalidates it', async () => {
    const rc = responseCache(fakeRedis());
    let calls = 0;
    const fn = async () => ++calls;
    await rc.wrap('k', 60, fn);
    await new Promise((r) => setTimeout(r, 0));
    await rc.invalidate();
    expect(await rc.wrap('k', 60, fn)).toBe(2);
  });

  it('never caches a missing result, and works without Redis', async () => {
    const redis = fakeRedis();
    const rc = responseCache(redis);
    await rc.wrap('none', 60, async () => null);
    expect([...redis.m.keys()].some((k) => k.endsWith(':none'))).toBe(false);
    expect(await responseCache(null).wrap('x', 60, async () => 7)).toBe(7);
  });

  it('falls back to computing when Redis fails', async () => {
    const broken = {
      get: async () => {
        throw new Error('down');
      },
      set: async () => {
        throw new Error('down');
      },
      incr: async () => {
        throw new Error('down');
      },
    };
    expect(await responseCache(broken).wrap('k', 60, async () => 'ok')).toBe('ok');
  });
});
