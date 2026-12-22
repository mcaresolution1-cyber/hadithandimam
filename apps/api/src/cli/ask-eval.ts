import { readFile } from 'node:fs/promises';
import { createAiProvider } from '@hl/ai';
import { createDb } from '@hl/db';
import { meiliFromEnv } from '../app.js';
import { detectLang } from '@hl/shared';
import { loadEnv } from '../env.js';
import { retrieve } from '../services/ask.js';

/*
 * Retrieval evaluation (spec M13): runs every question in data/eval/ask.json through the same
 * retrieval Ask uses and reports hits within the first k passages and correct "no source" results.
 * It never calls a model for answers (only for embedding the question), so it costs almost nothing.
 *   pnpm ask:eval
 */
const env = loadEnv(process.env);
const file = new URL('../../../../data/eval/ask.json', import.meta.url);
const set = JSON.parse(await readFile(file, 'utf8')) as {
  k: number;
  questions: { q: string; expect?: string[]; none?: boolean; note?: string }[];
};
const ai = createAiProvider({ ...process.env, NODE_ENV: process.env.NODE_ENV ?? 'development' });
if (!ai)
  throw new Error('No AI provider (set GEMINI_API_KEY, or run outside production for the dev one)');
const { db, client } = createDb(env.DATABASE_URL, { max: 2 });
let meili = null;
try {
  meili = meiliFromEnv(env);
} catch {
  meili = null;
}
let pass = 0;
console.log(
  `Embeddings: ${ai.embeddingModel}${ai.kind === 'dev' ? ' (dev: shared words only)' : ''}\n`,
);
for (const item of set.questions) {
  const passages = await retrieve(
    { db, meili, ai, env: process.env, prefix: env.MEILI_INDEX_PREFIX },
    { question: item.q, lang: detectLang(item.q), scope: 'all' },
    {
      minSimilarity: env.ASK_MIN_SIMILARITY,
      minCoverage: env.ASK_MIN_COVERAGE,
      maxPassages: set.k,
    },
  );
  const rank = item.none
    ? -1
    : passages.findIndex((p) =>
        (item.expect ?? []).some((e) =>
          (p.citation.chapter ?? '').toLowerCase().includes(e.toLowerCase()),
        ),
      );
  const ok = item.none ? passages.length === 0 : rank >= 0;
  if (ok) pass++;
  const got = passages
    .slice(0, 3)
    .map((p) => `${p.citation.bookSlug}: ${(p.citation.chapter ?? '').slice(0, 40)}`)
    .join(' | ');
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${item.q}${item.note ? `  (${item.note})` : ''}\n      ${
      item.none ? `${passages.length} passages` : rank >= 0 ? `hit at ${rank + 1}` : 'no hit'
    }${got ? `: ${got}` : ''}`,
  );
}
console.log(`\n${pass}/${set.questions.length} passed`);
await client.end();
