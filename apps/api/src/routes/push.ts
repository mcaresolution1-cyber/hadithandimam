import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql, type Db } from '@hl/db';
import { appName } from '@hl/shared';
import { requireUser } from '../auth/plugin.js';
import { ErrorBody } from '../schemas/common.js';
import type { PushSender } from '../notify/push.js';
import { notify } from '../notify/notify.js';

const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];
const errors = { 400: ErrorBody, 401: ErrorBody, 403: ErrorBody };
const Ok = z.object({ ok: z.literal(true) });
const Subscription = z.object({
  endpoint: z
    .string()
    .url()
    .max(1000)
    .refine((u) => u.startsWith('https://'), 'Push endpoints are https'),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

export const pushRoutes: FastifyPluginAsync<{ db: Db; push: PushSender | null }> = async (
  app,
  { db, push },
) => {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get(
    '/push/key',
    {
      schema: {
        tags: ['me'],
        operationId: 'getPushKey',
        summary: 'VAPID public key for PushManager.subscribe; null when push is off',
        response: {
          200: z.object({
            publicKey: z.string().nullable(),
            dev: z.boolean().describe('Dev fallback: messages are logged, not sent'),
          }),
        },
      },
    },
    async () => ({ publicKey: push?.publicKey ?? null, dev: push?.kind === 'dev' }),
  );
  r.post(
    '/me/push',
    {
      schema: {
        tags: ['me'],
        operationId: 'subscribePush',
        summary: 'Register this device for push notifications',
        security,
        body: Subscription,
        response: { 200: Ok, ...errors },
      },
    },
    async (req, reply) => {
      const user = requireUser(req);
      // One row per endpoint; a device that changes account moves with it.
      await db.execute(sql`insert into push_subscriptions (user_id, endpoint, keys)
        values (${user.id}, ${req.body.endpoint}, ${JSON.stringify(req.body.keys)}::jsonb)
        on conflict (endpoint) do update set user_id = excluded.user_id, keys = excluded.keys`);
      reply.header('cache-control', 'private, no-store');
      return { ok: true as const };
    },
  );
  r.delete(
    '/me/push',
    {
      schema: {
        tags: ['me'],
        operationId: 'unsubscribePush',
        summary: 'Stop push notifications on this device',
        security,
        body: z.object({ endpoint: z.string().max(1000) }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      const user = requireUser(req);
      await db.execute(
        sql`delete from push_subscriptions where user_id = ${user.id} and endpoint = ${req.body.endpoint}`,
      );
      return { ok: true as const };
    },
  );
  r.post(
    '/me/push/test',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        tags: ['me'],
        operationId: 'testPush',
        summary: 'Send a test notification to your own devices',
        security,
        response: {
          200: z.object({ sent: z.number().int(), removed: z.number().int() }),
          ...errors,
        },
      },
    },
    async (req) => {
      const user = requireUser(req);
      return notify(db, push, user.id, {
        type: 'test',
        title: appName(),
        body: 'Notifications are on.',
        url: '/',
      });
    },
  );
};
