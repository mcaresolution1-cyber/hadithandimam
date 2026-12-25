import { parseArgs } from 'node:util';
import { createAiProvider, TRANSLATION_LANGS, type TranslationLang } from '@hl/ai';
import { createDb } from '@hl/db';
import { collectBatches, submitTranslationBatch, translateDirect } from '../translate/pipeline.js';

const USAGE = `Usage: pnpm translate --lang <ur|en> [--book <slug>] [--limit <n>] [--batch | --collect]

Machine-translates hadith that have no translation in the language yet, most-read books first.
Results are stored as "Machine translated · pending review" for the reviewer queue.

  --batch      submit a Gemini Batch API job (about half the price); results arrive later
  --collect    store the results of finished batch jobs
  --max-usd    stop a direct run at this cost (default 2)

Without GEMINI_API_KEY the labelled dev fallback stores placeholders, never real translations.`;

const { values } = parseArgs({
  options: {
    lang: { type: 'string' },
    book: { type: 'string' },
    limit: { type: 'string' },
    'max-usd': { type: 'string' },
    batch: { type: 'boolean', default: false },
    collect: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
const lang = values.lang as TranslationLang | undefined;
if (values.help || (!values.collect && (!lang || !(lang in TRANSLATION_LANGS)))) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 1);
}
const ai = createAiProvider(process.env);
if (!ai) {
  console.error('Machine translation is off: set GEMINI_API_KEY');
  process.exit(1);
}
if (ai.kind === 'dev')
  console.warn('[DEV FALLBACK] No GEMINI_API_KEY: storing labelled placeholders only.');
const { db, client } = createDb(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', {
  max: 4,
});
try {
  const log = (m: string) => console.log(m);
  const limit = values.limit ? Number(values.limit) : undefined;
  const res = values.collect
    ? { finished: await collectBatches(db, ai, log) }
    : values.batch
      ? await submitTranslationBatch(db, ai, { lang: lang!, book: values.book, limit, log })
      : await translateDirect(db, ai, {
          lang: lang!,
          book: values.book,
          limit,
          maxUsd: Number(values['max-usd'] ?? 2),
          log,
        });
  console.log(JSON.stringify(res, null, 2));
} finally {
  await client.end();
}
