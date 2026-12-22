import type { Job } from 'bullmq';
import { createAiProvider } from '@hl/ai';
import type { TranslationLang } from '@hl/ai';
import { collectBatches, submitTranslationBatch, translateDirect } from '../translate/pipeline.js';
import { conn } from './conn.js';

export interface TranslateJobData {
  lang: TranslationLang;
  book?: string;
  limit?: number;
  mode?: 'direct' | 'batch';
  createdBy?: string | null;
}

function provider() {
  const ai = createAiProvider(process.env);
  if (!ai)
    throw new Error(
      'Machine translation is off: set GEMINI_API_KEY (no dev fallback in production)',
    );
  return ai;
}

/**
 * `translate` queue. "run": translate the gaps for one language (direct, or a Batch API job).
 * "collect" (repeatable): store finished batch results as pending drafts for review.
 */
export async function translateProcessor(job: Job<TranslateJobData>) {
  const ai = provider();
  const log = (m: string) => void job.log(m);
  if (job.name === 'collect') return { finished: await collectBatches(conn().db, ai, log) };
  const o = { ...job.data, log };
  if (o.mode === 'batch') return submitTranslationBatch(conn().db, ai, o);
  return translateDirect(conn().db, ai, { ...o, maxUsd: 5 });
}
