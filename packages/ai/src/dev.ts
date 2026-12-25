import { createHash } from 'node:crypto';
import { normalizeQuery } from '@hl/shared';
import type { AiProvider, BatchItem, BatchJob, GenerateResult } from './provider.js';

/** Every piece of dev-fallback output starts with this, so it can never pass for real content. */
export const DEV_LABEL =
  '[DEV FALLBACK: no AI key configured; this is not a real translation or answer]';
export const DEV_MODEL = 'dev-fallback';

function tokens(text: string) {
  return normalizeQuery(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1);
}

/**
 * Deterministic local embeddings for development: a hashed bag of words plus character trigrams.
 * Retrieval with them is lexical, not semantic; good enough to exercise the pipeline offline.
 */
export function hashEmbedding(text: string, dim: number) {
  const v = new Array<number>(dim).fill(0);
  const add = (feature: string, weight: number) => {
    const h = createHash('sha1').update(feature).digest();
    const i = h.readUInt32BE(0) % dim;
    v[i]! += h[4]! & 1 ? weight : -weight;
  };
  for (const t of tokens(text)) {
    add(`w:${t}`, 1);
    for (let i = 0; i + 3 <= t.length; i++) add(`g:${t.slice(i, i + 3)}`, 0.3);
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

/**
 * Labelled stand-in for local development and tests. It never invents content: generate() returns
 * the dev label plus a note of what was asked, and callers that need structured output (the
 * translator, Ask AI) build their own labelled placeholder when `kind === 'dev'`.
 */
export function devProvider(embeddingDim = 768): AiProvider {
  const batches = new Map<string, BatchJob>();
  const generate = async (req: { prompt: string }): Promise<GenerateResult> => ({
    text: `${DEV_LABEL} (${req.prompt.length} characters of prompt received)`,
    model: DEV_MODEL,
    usage: { inputTokens: 0, outputTokens: 0 },
  });
  return {
    kind: 'dev',
    model: DEV_MODEL,
    embeddingModel: 'dev-hash',
    embeddingDim,
    generate,
    async embed(texts) {
      return texts.map((t) => hashEmbedding(t, embeddingDim));
    },
    async submitBatch(items: BatchItem[]) {
      const id = `dev-batches/${batches.size + 1}`;
      const results = new Map<string, GenerateResult>();
      for (const it of items) results.set(it.key, await generate(it));
      const job: BatchJob = { id, state: 'succeeded', results };
      batches.set(id, job);
      return job;
    },
    async getBatch(id: string) {
      const job = batches.get(id);
      if (!job) throw new Error(`Unknown dev batch ${id}`);
      return job;
    },
  };
}
