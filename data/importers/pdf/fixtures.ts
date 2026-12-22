import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { schema, type Db } from '@hl/db';
import { createStorage, type Storage } from '@hl/storage';
import { sourceByKey } from '../lib/job.js';
import { FIXTURES_DIR } from '../lib/raw.js';
import { ingestPdf, registerPdf } from './pipeline.js';

/**
 * Development sample for the PDF reader: the two fixture PDFs (data/scripts/make-pdf-fixtures.cjs),
 * which typeset Arabic of Al-Kafi vol. 1 from the Thaqalayn excerpt (CC BY 4.0). The book title
 * says it is a test fixture; it is not a real edition.
 */
export const PDF_FIXTURE_BOOK = 'al-kafi-sample-pdf';

export async function importPdfFixtures(
  db: Db,
  opts: { storage?: Storage; log?: (m: string) => void } = {},
) {
  const storage = opts.storage ?? createStorage(process.env);
  const source = await sourceByKey(db, 'thaqalayn');
  const [book] = await db
    .insert(schema.books)
    .values({
      slug: PDF_FIXTURE_BOOK,
      titleAr: 'الكافي، الجزء الأول (نموذج PDF للاختبار)',
      titleEn: 'Al-Kafi, vol. 1 (sample PDF, test fixture)',
      category: 'pdf',
      kind: 'pdf',
      sourceId: source.id,
      license: 'CC BY 4.0',
      status: 'published',
      descriptionMd:
        'Test fixture: two pages typeset from the Thaqalayn text of Al-Kafi, as a digital PDF and as a scan, to exercise the PDF reader and OCR.',
    })
    .onConflictDoUpdate({ target: schema.books.slug, set: { kind: 'pdf' } })
    .returning({ id: schema.books.id });
  const stats: Record<string, number> = {};
  for (const [name, edition] of [
    ['kafi-scan.pdf', 'Test fixture: scanned (image-only) rendering'],
    ['kafi-text.pdf', 'Test fixture: digital rendering with a text layer'],
  ] as const) {
    const file = await readFile(join(FIXTURES_DIR, 'pdf', name));
    const reg = await registerPdf(db, storage, {
      bookId: book!.id,
      file,
      language: 'ar',
      license: 'CC BY 4.0',
      edition,
    });
    const r = await ingestPdf(db, reg.id, { storage, log: opts.log });
    stats[`${name}:pages`] = r.pages;
    stats[`${name}:ocrPages`] = r.ocrPages;
  }
  return stats;
}
