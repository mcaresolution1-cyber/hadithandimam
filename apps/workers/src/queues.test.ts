import { describe, expect, it } from 'vitest';
import { QUEUES, redisConnection } from './queues.js';
import { processors } from './jobs/index.js';

describe('queues', () => {
  it('has a processor for every queue', () => {
    expect(Object.keys(processors).sort()).toEqual([...QUEUES].sort());
  });
  it('parses the redis url', () => {
    expect(redisConnection('redis://:pw@redis:6380')).toMatchObject({
      host: 'redis',
      port: 6380,
      password: 'pw',
    });
  });
});

describe('import queue', () => {
  it('rejects unknown kinds before touching the database', async () => {
    const { importProcessor } = await import('./jobs/import.js');
    await expect(importProcessor({ data: { kind: 'nope' } } as never)).rejects.toThrow(
      /Unknown import kind/,
    );
  });
});

describe('reindex queue', () => {
  it('has a real processor', async () => {
    const { processors: p } = await import('./jobs/index.js');
    const { reindexProcessor } = await import('./jobs/reindex.js');
    expect(p.reindex).toBe(reindexProcessor);
  });
});
