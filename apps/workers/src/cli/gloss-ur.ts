import { parseArgs } from 'node:util';
import { createAiProvider } from '@hl/ai';
import { createDb } from '@hl/db';
import { glossUrdu } from '../dictionary/gloss-ur.js';

const USAGE = `Usage: pnpm gloss:ur [--limit <n>] [--max-usd <usd>]

Machine-translates the English glosses of dictionary words into Urdu, most-used words first,
and labels them with the model. Needs GEMINI_API_KEY; without it nothing is written.
Reindex search afterwards (pnpm search:reindex) so Urdu meanings are searchable.`;

const { values } = parseArgs({
  options: {
    limit: { type: 'string' },
    'max-usd': { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
const ai = createAiProvider(process.env);
if (!ai || ai.kind !== 'gemini') {
  console.error('Urdu glosses need GEMINI_API_KEY; nothing written (no placeholders).');
  process.exit(1);
}
const { db, client } = createDb(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', {
  max: 2,
});
try {
  const res = await glossUrdu(db, ai, {
    limit: values.limit ? Number(values.limit) : undefined,
    maxUsd: values['max-usd'] ? Number(values['max-usd']) : undefined,
    log: console.log,
  });
  console.log(JSON.stringify(res, null, 2));
} finally {
  await client.end();
}
