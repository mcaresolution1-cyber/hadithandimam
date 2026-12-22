import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';

const env = loadEnv({ NODE_ENV: 'test' });

describe('api foundation', () => {
  it('reports healthy when all checks pass', async () => {
    const app = await buildApp({ env, logger: false, checks: { db: async () => {} } });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', checks: { db: 'ok' } });
    await app.close();
  });

  it('returns 503 when a dependency is down', async () => {
    const app = await buildApp({
      env,
      logger: false,
      checks: {
        db: async () => {
          throw new Error('connection refused');
        },
      },
    });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json().checks.db).toBe('connection refused');
    await app.close();
  });

  it('serves /v1 and an OpenAPI document', async () => {
    const app = await buildApp({ env, logger: false });
    expect((await app.inject({ url: '/v1/' })).json()).toEqual({
      name: 'Hadith Library',
      version: 'v1',
    });
    const spec = (await app.inject({ url: '/v1/openapi.json' })).json();
    expect(spec.openapi).toBe('3.1.0');
    expect(Object.keys(spec.paths)).toContain('/health');
    await app.close();
  });
});
