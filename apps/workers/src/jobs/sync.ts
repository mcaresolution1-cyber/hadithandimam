import type { Job } from 'bullmq';
import { sql } from '@hl/db';
import { syncThaqalayn } from '@hl/data';
import { conn } from './conn.js';

export interface SyncJobData {
  book?: string;
  full?: boolean;
}

/**
 * `sync` queue (monthly, and on demand from the admin): compare Thaqalayn with the library and
 * record differences for approval. Admins get an in-app notification when there is something to
 * review.
 */
export async function syncProcessor(job: Job<SyncJobData>) {
  const { db } = conn();
  const stats = await syncThaqalayn(db, { ...job.data, log: (m) => void job.log(m) });
  if (stats.diffs > 0 || stats.new_upstream_volumes > 0) {
    const payload = JSON.stringify({
      title: 'Thaqalayn sync: changes to review',
      body: `${stats.diffs} differences, ${stats.new_upstream_volumes} new volumes upstream`,
      url: '/en/admin/sync',
    });
    await db.execute(sql`insert into notifications (user_id, type, payload)
      select id, 'sync', ${payload}::jsonb from users where role = 'admin' and disabled_at is null`);
  }
  return stats;
}
