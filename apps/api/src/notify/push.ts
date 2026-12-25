import webpush from 'web-push';
import type { FastifyBaseLogger } from 'fastify';
import type { Env } from '../env.js';

export interface PushSubscriptionData {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
}
export type PushResult = 'sent' | 'gone' | 'failed';

/** Sends web push messages. The real sender uses VAPID; the dev sender only logs. */
export interface PushSender {
  readonly kind: 'webpush' | 'dev';
  /** VAPID public key for PushManager.subscribe (applicationServerKey). */
  readonly publicKey: string;
  send(sub: PushSubscriptionData, payload: PushPayload): Promise<PushResult>;
}

export function webPushSender(publicKey: string, privateKey: string, subject: string): PushSender {
  const details = { subject, publicKey, privateKey };
  return {
    kind: 'webpush',
    publicKey,
    async send(sub, payload) {
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload), {
          vapidDetails: details,
          TTL: 24 * 3600,
        });
        return 'sent';
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // 404/410: the browser dropped the subscription.
        return status === 404 || status === 410 ? 'gone' : 'failed';
      }
    },
  };
}

/** DEV FALLBACK: no VAPID keys. Subscriptions are stored; messages are logged, not sent. */
export function devPushSender(
  log: Pick<FastifyBaseLogger, 'info'>,
): PushSender & { outbox: { endpoint: string; payload: PushPayload }[] } {
  const keys = webpush.generateVAPIDKeys(); // ephemeral, so browsers can still subscribe in dev
  const outbox: { endpoint: string; payload: PushPayload }[] = [];
  return {
    kind: 'dev',
    publicKey: keys.publicKey,
    outbox,
    async send(sub, payload) {
      outbox.push({ endpoint: sub.endpoint, payload });
      log.info(
        { endpoint: sub.endpoint.slice(0, 60), payload },
        '[DEV PUSH - not sent] no VAPID keys configured',
      );
      return 'sent';
    },
  };
}

/** Real sender when keys are set; the dev sender outside production; null (push off) otherwise. */
export function createPushSender(env: Env, log: FastifyBaseLogger): PushSender | null {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
    return webPushSender(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT);
  if (env.NODE_ENV === 'production') {
    log.warn('VAPID keys missing: web push is off (in-app notifications still work)');
    return null;
  }
  return devPushSender(log);
}
