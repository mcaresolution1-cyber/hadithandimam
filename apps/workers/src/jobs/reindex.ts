import type { Job } from 'bullmq';
import { conn } from './conn.js';
import { meiliClient, reindexAll, SCOPES, type Scope } from '@hl/search';

export interface ReindexJobData {
  /** Default: every scope. */
  scopes?: Scope[];
  /** Replace only this book's documents in the live indexes. */
  book?: string;
}

/** `reindex` queue: rebuilds Meilisearch indexes from Postgres (full rebuilds swap in atomically). */
export async function reindexProcessor(job: Job<ReindexJobData>) {
  const scopes = job.data.scopes?.filter((s) => (SCOPES as readonly string[]).includes(s));
  const res = await reindexAll(conn().db, meiliClient(), {
    scopes: scopes?.length ? scopes : undefined,
    book: job.data.book,
    log: (m) => void job.updateProgress({ at: m }),
  });
  return res;
}
