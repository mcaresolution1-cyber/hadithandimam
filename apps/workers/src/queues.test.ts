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
