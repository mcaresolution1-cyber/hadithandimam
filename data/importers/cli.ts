import { parseArgs } from 'node:util';
import { dbFromEnv } from './lib/job.js';
import { IMPORT_KINDS, runImport, type ImportKind } from './run.js';

const USAGE = `Usage: pnpm run import <${IMPORT_KINDS.join('|')}> [options]

  --book <slug>        e.g. al-kafi (thaqalayn), tahdhib-al-ahkam (thaqalayn-net) or tuhaf-al-uqul (bookscollection)
  --volume <n>         thaqalayn, thaqalayn-net: one volume of --book
  --ids <1,2>          thaqalayn: Thaqalayn ids
  --editions <a,b>     fawaz-quran: edition names (default: 3 Urdu + 2 English)
  --limit <n>          bookscollection: first n books
  --refresh            download sources again instead of using data/raw

Examples:
  pnpm run import thaqalayn --book al-kafi --volume 1
  pnpm run import thaqalayn-net             # Faqih, Tahdhib and three shorter books
  pnpm run import names                     # Urdu book titles, author names in all scripts
  pnpm run import duas                      # duas and ziyarat from Zad al-Maad (Miftah al-Jinan)
  pnpm run import dictionary-translit       # Latin transliterations for dictionary search
  pnpm run import quran
  pnpm run import bookscollection
  pnpm run import glossary
  pnpm run import dev-subset`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    book: { type: 'string' },
    volume: { type: 'string' },
    ids: { type: 'string' },
    editions: { type: 'string' },
    limit: { type: 'string' },
    refresh: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const kind = positionals[0] as ImportKind | undefined;
if (values.help || !kind || !(IMPORT_KINDS as readonly string[]).includes(kind)) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 1);
}

const { db, client } = dbFromEnv();
const started = Date.now();
try {
  const results = await runImport(db, kind, {
    book: values.book,
    volume: values.volume ? Number(values.volume) : undefined,
    ids: values.ids?.split(',').map(Number),
    editions: values.editions?.split(','),
    limit: values.limit ? Number(values.limit) : undefined,
    refresh: values.refresh,
  });
  console.log(
    JSON.stringify({ kind, seconds: Math.round((Date.now() - started) / 1000), results }, null, 2),
  );
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}
