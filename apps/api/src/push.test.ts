import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { buildApp } from './app.js';
import { devMailer } from './auth/mail.js';
import { loadEnv } from './env.js';
import type { PushPayload, PushResult, PushSender, PushSubscriptionData } from './notify/push.js';
import { createPushSender } from './notify/push.js';

/** A stub push service: records messages; endpoints containing "gone" answer 410. */
const sent: { endpoint: string; payload: PushPayload }[] = [];
const stub: PushSender = {
  kind: 'webpush',
  publicKey: 'BStubPublicKey',
  async send(sub: PushSubscriptionData, payload: PushPayload): Promise<PushResult> {
    if (sub.endpoint.includes('gone')) return 'gone';
    sent.push({ endpoint: sub.endpoint, payload });
    return 'sent';
  },
};
const env = loadEnv({
  NODE_ENV: 'test',
  RATE_LIMIT_MAX: '10000',
  AUTH_RATE_LIMIT_MAX: '10000',
  WEB_URL: 'http://web.test',
});
let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
const keys = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};

async function signUp(email: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { email, password: 'correct horse battery', name: 'Reader' },
  });
  const c = res.cookies.find((x) => x.name === 'hl_session')!;
  return { cookie: `hl_session=${c.value}`, id: res.json().user.id as string };
}
const call = (method: 'GET' | 'POST' | 'DELETE', url: string, cookie?: string, payload?: object) =>
  app.inject({
    method,
    url: `/v1${url}`,
    headers: { ...(cookie ? { cookie, 'x-hl-csrf': '1' } : {}) },
    ...(payload ? { payload } : {}),
  });

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'push' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  app = await buildApp({ env, db, logger: false, push: stub, mailer: devMailer(), meili: null });
});
afterAll(async () => {
  await app?.close();
  await close?.();
});

describe('web push', () => {
  it('publishes the public key', async () => {
    expect((await call('GET', '/push/key')).json()).toEqual({
      publicKey: 'BStubPublicKey',
      dev: false,
    });
  });

  it('needs an account and an https endpoint', async () => {
    expect(
      (await call('POST', '/me/push', undefined, { endpoint: 'https://push.example/x', keys }))
        .statusCode,
    ).toBe(401);
    const a = await signUp('push-a@example.com');
    expect(
      (await call('POST', '/me/push', a.cookie, { endpoint: 'http://push.example/x', keys }))
        .statusCode,
    ).toBe(400);
  });

  it('subscribes, sends, drops dead subscriptions and stores the in-app notification', async () => {
    const a = await signUp('push-b@example.com');
    expect(
      (await call('POST', '/me/push', a.cookie, { endpoint: 'https://push.example/b1', keys }))
        .statusCode,
    ).toBe(200);
    // Re-subscribing the same endpoint is idempotent.
    expect(
      (await call('POST', '/me/push', a.cookie, { endpoint: 'https://push.example/b1', keys }))
        .statusCode,
    ).toBe(200);
    await call('POST', '/me/push', a.cookie, { endpoint: 'https://push.example/gone-b2', keys });
    const res = await call('POST', '/me/push/test', a.cookie);
    expect(res.json()).toEqual({ sent: 1, removed: 1 });
    expect(sent.at(-1)).toMatchObject({
      endpoint: 'https://push.example/b1',
      payload: { tag: 'test' },
    });
    const left = (await db.execute(
      sql`select endpoint from push_subscriptions where user_id = ${a.id}`,
    )) as unknown as { endpoint: string }[];
    expect(left.map((x) => x.endpoint)).toEqual(['https://push.example/b1']);
    const n = (await call('GET', '/me/notifications', a.cookie)).json();
    expect(n.items[0]).toMatchObject({ type: 'test' });
  });

  it('only removes your own subscription; a device that changes account moves with it', async () => {
    const a = await signUp('push-c@example.com');
    const b = await signUp('push-d@example.com');
    await call('POST', '/me/push', a.cookie, { endpoint: 'https://push.example/shared', keys });
    await call('DELETE', '/me/push', b.cookie, { endpoint: 'https://push.example/shared' });
    let owner = (await db.execute(
      sql`select user_id from push_subscriptions where endpoint = 'https://push.example/shared'`,
    )) as unknown as { user_id: string }[];
    expect(owner[0]!.user_id).toBe(a.id);
    await call('POST', '/me/push', b.cookie, { endpoint: 'https://push.example/shared', keys });
    owner = (await db.execute(
      sql`select user_id from push_subscriptions where endpoint = 'https://push.example/shared'`,
    )) as unknown as { user_id: string }[];
    expect(owner).toEqual([{ user_id: b.id }]);
  });

  it('falls back to the dev sender outside production and turns push off in production', () => {
    const log = { info() {}, warn() {} } as never;
    expect(createPushSender(loadEnv({ NODE_ENV: 'development' }), log)?.kind).toBe('dev');
    expect(
      createPushSender(loadEnv({ NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(40) }), log),
    ).toBeNull();
    const real = createPushSender(
      loadEnv({
        NODE_ENV: 'production',
        AUTH_SECRET: 'x'.repeat(40),
        VAPID_PUBLIC_KEY: 'p',
        VAPID_PRIVATE_KEY: 'k',
      }),
      log,
    );
    expect(real?.kind).toBe('webpush');
  });
});
