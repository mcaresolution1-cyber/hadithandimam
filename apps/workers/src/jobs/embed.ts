import type { Job } from 'bullmq';
import { createAiProvider } from '@hl/ai';
import { buildHadithChunks, embedChunks } from '@hl/data';
import { conn } from './conn.js';

export interface EmbedJobData {
  /** Rebuild hadith chunks first (after an import or a translation is approved). */
  chunks?: boolean;
  book?: string;
  limit?: number;
}

/** `embed` queue: keeps Ask's chunks and embeddings current. */
export async function embedProcessor(job: Job<EmbedJobData>) {
  const ai = createAiProvider(process.env);
  if (!ai) throw new Error('AI is off: set GEMINI_API_KEY');
  const { db } = conn();
  const log = (m: string) => void job.log(m);
  if (job.data.chunks) await buildHadithChunks(db, { book: job.data.book, log });
  return embedChunks(db, ai, { limit: job.data.limit, log });
}
