import type { Db } from '@hl/db';
import { importThaqalayn } from './thaqalayn.js';
import { importThaqalaynNet } from './thaqalayn-net.js';
import { importTanzil } from './tanzil.js';
import { importFawazQuran } from './fawaz-quran.js';
import { importBooksCollection } from './bookscollection.js';
import { importGlossary } from './glossary.js';
import { importPdfFixtures } from './pdf/fixtures.js';
import { importLane } from './dictionary/lane.js';
import { buildWordIndex } from './dictionary/camel.js';
import { buildHadithChunks } from './ai/chunks.js';
import { fillNames } from './names.js';
import { importDuas } from './duas.js';
import { fillTranslit } from './dictionary/translit.js';
import { tidyText } from './tidy-text.js';

const namesCounts = (n: Awaited<ReturnType<typeof fillNames>>) => ({
  bookTitlesUr: n.bookTitlesUr,
  authorsFilled: n.authorsFilled,
  authorsUnknown: n.authorsUnknown.length,
});

export const IMPORT_KINDS = [
  'thaqalayn',
  'thaqalayn-net',
  'tanzil',
  'fawaz-quran',
  'quran',
  'bookscollection',
  'glossary',
  'pdf-fixtures',
  'lane',
  'word-index',
  'dictionary',
  'chunks',
  'names',
  'duas',
  'dictionary-translit',
  'tidy-text',
  'dev-subset',
  'all',
] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export interface ImportArgs {
  book?: string;
  volume?: number;
  ids?: number[];
  editions?: string[];
  limit?: number;
  refresh?: boolean;
  quiet?: boolean;
}

/** Small real subset for local development (spec §5 `pnpm seed:dev`). */
export const DEV_SUBSET = {
  thaqalayn: { book: 'al-kafi', volume: 1 },
  bookscollection: ['al-ajurrumiyya', 'awzan-al-maqadir'],
};

/** Entry point shared by the CLI and the `import` worker queue. */
export async function runImport(db: Db, kind: ImportKind, args: ImportArgs = {}) {
  const results: Record<string, Record<string, number>> = {};
  const quran = async () => {
    results.tanzil = await importTanzil(db, args);
    results['fawaz-quran'] = await importFawazQuran(db, args);
  };
  switch (kind) {
    case 'thaqalayn':
      results.thaqalayn = await importThaqalayn(db, args);
      break;
    case 'thaqalayn-net':
      results['thaqalayn-net'] = await importThaqalaynNet(db, args);
      break;
    case 'dictionary-translit':
      results['dictionary-translit'] = await fillTranslit(db, { log: console.log });
      break;
    case 'tidy-text':
      results['tidy-text'] = await tidyText(db, { log: console.log });
      break;
    case 'names':
      results.names = namesCounts(await fillNames(db, console.log));
      break;
    case 'duas':
      results.duas = await importDuas(db, { log: console.log });
      break;
    case 'tanzil':
      results.tanzil = await importTanzil(db, args);
      break;
    case 'fawaz-quran':
      results['fawaz-quran'] = await importFawazQuran(db, args);
      break;
    case 'quran':
      await quran();
      break;
    case 'bookscollection':
      results.bookscollection = await importBooksCollection(db, args);
      break;
    case 'glossary':
      results.glossary = await importGlossary(db);
      break;
    case 'pdf-fixtures':
      results['pdf-fixtures'] = await importPdfFixtures(db);
      break;
    case 'lane':
      results.lane = await importLane(db, args);
      break;
    case 'word-index':
      results['word-index'] = await buildWordIndex(db, args);
      break;
    case 'dictionary':
      results.lane = await importLane(db, args);
      results['word-index'] = await buildWordIndex(db, args);
      results['dictionary-translit'] = await fillTranslit(db, { log: console.log });
      break;
    case 'chunks':
      results.chunks = {
        ...(await buildHadithChunks(db, {
          book: args.book,
          log: args.quiet ? undefined : (m) => console.log(`[chunks] ${m}`),
        })),
      };
      break;
    case 'dev-subset':
      results.thaqalayn = await importThaqalayn(db, { ...args, ...DEV_SUBSET.thaqalayn });
      await quran();
      for (const book of DEV_SUBSET.bookscollection)
        results[`bookscollection:${book}`] = await importBooksCollection(db, { ...args, book });
      results.glossary = await importGlossary(db);
      // Needs poppler and Tesseract; the rest of the dev data does not depend on it.
      try {
        results['pdf-fixtures'] = await importPdfFixtures(db);
      } catch (e) {
        console.warn(`[pdf-fixtures] skipped: ${e instanceof Error ? e.message : String(e)}`);
      }
      // Needs git access and CAMeL Tools (data/python/setup.sh).
      try {
        results.lane = await importLane(db, args);
        results['word-index'] = await buildWordIndex(db, args);
      } catch (e) {
        console.warn(`[dictionary] skipped: ${e instanceof Error ? e.message : String(e)}`);
      }
      // Retrieval units for Ask; embed them afterwards with `pnpm embed`.
      results.chunks = { ...(await buildHadithChunks(db, { book: 'al-kafi' })) };
      break;
    case 'all':
      results.thaqalayn = await importThaqalayn(db, args);
      results['thaqalayn-net'] = await importThaqalaynNet(db, args);
      await quran();
      results.bookscollection = await importBooksCollection(db, args);
      results.glossary = await importGlossary(db);
      results.names = namesCounts(await fillNames(db, console.log));
      results.duas = await importDuas(db, { log: console.log });
      results['tidy-text'] = await tidyText(db, { log: console.log });
      results.lane = await importLane(db, args);
      results['word-index'] = await buildWordIndex(db, args);
      results['dictionary-translit'] = await fillTranslit(db, { log: console.log });
      results.chunks = { ...(await buildHadithChunks(db)) };
      break;
    default:
      throw new Error(
        `Unknown import kind "${kind as string}". Use one of: ${IMPORT_KINDS.join(', ')}`,
      );
  }
  return results;
}
