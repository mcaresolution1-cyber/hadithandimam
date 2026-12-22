import { createDb } from '@hl/db';
import { applySettings, reindexAll, meiliClient } from './indexer.js';
import { SCOPES, type Scope } from './indexes.js';

/*
 *   pnpm search:reindex                 # every scope, rebuilt and swapped in
 *   pnpm search:reindex hadith quran    # some scopes
 *   pnpm search:reindex --book al-kafi  # one book, in place
 *   pnpm search:reindex --settings      # only re-apply index settings
 */
const args = process.argv.slice(2);
const bookAt = args.indexOf('--book');
const book = bookAt >= 0 ? args[bookAt + 1] : undefined;
const scopes = args.filter(
  (a, i) => (SCOPES as readonly string[]).includes(a) && i !== bookAt + 1,
) as Scope[];
const { db, client } = createDb(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl');
try {
  if (args.includes('--settings')) {
    await applySettings(meiliClient(), { scopes: scopes.length ? scopes : undefined });
    console.log('settings applied');
    process.exit(0);
  }
  const res = await reindexAll(db, meiliClient(), {
    scopes: scopes.length ? scopes : undefined,
    book,
    log: (m) => process.stdout.write(`\r${m}   `),
  });
  process.stdout.write('\n');
  for (const r of res)
    console.log(
      `${r.scope.padEnd(10)} ${String(r.documents).padStart(7)} docs  ${(r.ms / 1000).toFixed(1)}s`,
    );
} finally {
  await client.end();
}
