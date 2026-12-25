import { parseArgs } from 'node:util';
import { createAiProvider } from '@hl/ai';
import { buildHadithChunks, embedChunks } from '@hl/data';
import { createDb } from '@hl/db';

const USAGE = `Usage: pnpm embed [--chunks] [--book <slug>] [--limit <n>]

Embeds Ask chunks that have no embedding (or one from another model). Resumable.
  --chunks   rebuild hadith chunks first (also done by "pnpm run import chunks")

With GEMINI_API_KEY the embeddings are Gemini's (cost logged to ai_jobs). Without one they are
the labelled dev embeddings (hashed words): retrieval then works on shared words, not meaning.`;

const { values } = parseArgs({
  options: {
    chunks: { type: 'boolean', default: false },
    book: { type: 'string' },
    limit: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
const ai = createAiProvider({ ...process.env, NODE_ENV: process.env.NODE_ENV ?? 'development' });
if (!ai) {
  console.error('AI is off: set GEMINI_API_KEY');
  process.exit(1);
}
if (ai.kind === 'dev') console.warn('[DEV FALLBACK] hashed-word embeddings (no GEMINI_API_KEY).');
const { db, client } = createDb(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', {
  max: 2,
});
try {
  const log = (m: string) => console.log(m);
  if (values.chunks) await buildHadithChunks(db, { book: values.book, log });
  const stats = await embedChunks(db, ai, {
    limit: values.limit ? Number(values.limit) : undefined,
    log,
  });
  console.log(JSON.stringify(stats));
} finally {
  await client.end();
}
