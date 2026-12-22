import { sql, type Db } from '@hl/db';
import type { PushPayload, PushSender } from './push.js';

/**
 * Records an in-app notification and pushes it to every device the user subscribed. Dead
 * subscriptions are removed. Producers (review decisions, new content…) call this.
 */
export async function notify(
  db: Db,
  push: PushSender | null,
  userId: string,
  n: { type: string; title: string; body?: string; url?: string; data?: Record<string, unknown> },
) {
  const payload = { title: n.title, body: n.body ?? null, url: n.url ?? null, ...(n.data ?? {}) };
  await db.execute(
    sql`insert into notifications (user_id, type, payload) values (${userId}, ${n.type}, ${JSON.stringify(payload)}::jsonb)`,
  );
  if (!push) return { sent: 0, removed: 0 };
  const subs = (await db.execute(
    sql`select id, endpoint, keys from push_subscriptions where user_id = ${userId}`,
  )) as unknown as { id: string; endpoint: string; keys: { p256dh: string; auth: string } }[];
  const msg: PushPayload = { title: n.title, body: n.body, url: n.url, tag: n.type };
  let sent = 0;
  let removed = 0;
  for (const s of subs) {
    const r = await push.send({ endpoint: s.endpoint, keys: s.keys }, msg);
    if (r === 'sent') sent++;
    if (r === 'gone') {
      await db.execute(sql`delete from push_subscriptions where id = ${s.id}`);
      removed++;
    }
  }
  return { sent, removed };
}
