import type { Db } from '@hl/db';
import { importThaqalayn } from './thaqalayn.js';
import { importTanzil } from './tanzil.js';
import { importFawazQuran } from './fawaz-quran.js';
import { importBooksCollection } from './bookscollection.js';
import { importGlossary } from './glossary.js';
import { importPdfFixtures } from './pdf/fixtures.js';

export const IMPORT_KINDS = [
  'thaqalayn',
  'tanzil',
  'fawaz-quran',
  'quran',
  'bookscollection',
  'glossary',
  'pdf-fixtures',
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
      break;
    case 'all':
      results.thaqalayn = await importThaqalayn(db, args);
      await quran();
      results.bookscollection = await importBooksCollection(db, args);
      results.glossary = await importGlossary(db);
      break;
    default:
      throw new Error(
        `Unknown import kind "${kind as string}". Use one of: ${IMPORT_KINDS.join(', ')}`,
      );
  }
  return results;
}
