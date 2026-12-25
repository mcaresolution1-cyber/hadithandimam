import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, schema, seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { localStorage, type Storage } from '@hl/storage';
import { RAW_DIR } from '../lib/raw.js';
import { ingestPdf, refreshPdfText, registerPdf } from './pipeline.js';
import {
  agreement,
  cleanPageText,
  parseTesseractTsv,
  stripRunningHeads,
  tesseractLangs,
} from './text.js';
import { systemTools, type PdfTools } from './tools.js';

const has = (cmd: string, arg = '-v') => {
  try {
    execFileSync(cmd, [arg], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const TOOLS = has('pdftoppm') && has('tesseract', '--version');

let db: Db;
let close: () => Promise<void>;
let storage: Storage;
let bookId: number;
const fixture = (name: string) => readFile(join(RAW_DIR, 'pdf', name));

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'pdf' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  storage = localStorage(await mkdtemp(join(tmpdir(), 'hl-pdf-test-')));
  const [src] = await db.select().from(schema.sources).where(eq(schema.sources.key, 'thaqalayn'));
  const [b] = await db
    .insert(schema.books)
    .values({
      slug: 'pdf-fixture',
      titleAr: 'الكافي',
      titleEn: 'Al-Kafi (PDF test fixture)',
      category: 'pdf',
      kind: 'pdf',
      sourceId: src!.id,
      status: 'draft',
    })
    .returning({ id: schema.books.id });
  bookId = b!.id;
});
afterAll(async () => close?.());

describe('page text', () => {
  it('drops bidi marks and folds presentation forms, keeping honorific ligatures', () => {
    expect(cleanPageText('\u202bﻻ إله\u202c ‎٠‏ ﷺ\f')).toBe('لا إله ٠ ﷺ');
  });

  it('groups Tesseract words into lines and paragraphs with confidences', () => {
    const row = (b: number, p: number, l: number, w: number, conf: number, text: string, h = 40) =>
      ['5', '1', b, p, l, w, 0, 0, 10, h, conf, text].join('\t');
    const tsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '4\t1\t1\t1\t1\t0\t0\t0\t0\t0\t-1\t',
      row(1, 1, 1, 1, 90, 'قال'),
      row(1, 1, 1, 2, 70, '\u200fرسول'),
      row(1, 1, 2, 1, 80, 'الله'),
      row(1, 2, 1, 1, 60, 'باب'),
      row(1, 2, 1, 2, -1, ''),
      row(1, 2, 2, 1, 95, '٠ َ', 6), // vowel-mark noise between lines
    ].join('\n');
    const r = parseTesseractTsv(tsv);
    expect(r.text).toBe('قال رسول\nالله\n\nباب');
    expect(r.lines).toEqual([
      { text: 'قال رسول', confidence: 0.8 },
      { text: 'الله', confidence: 0.8 },
      { text: 'باب', confidence: 0.6 },
    ]);
    expect(r.confidence).toBe(0.75);
    expect(r.words).toBe(4);
  });

  it('removes running heads and page numbers for search, not for display', () => {
    const pages = [
      'الكافي · الجزء الأول\nنص الصفحة الأولى\n1',
      'الكافي · الجزء الأول\nنص الصفحة الثانية\n٢',
      'الكافي · الجزء الأول\nنص الثالثة\n- 3 -',
    ];
    expect(stripRunningHeads(pages)).toEqual([
      'نص الصفحة الأولى',
      'نص الصفحة الثانية',
      'نص الثالثة',
    ]);
    // A single page has nothing to compare against: only the page number goes.
    expect(stripRunningHeads(['عنوان\nنص\n5'])).toEqual(['عنوان\nنص']);
  });

  it('chooses language packs that are installed', () => {
    expect(tesseractLangs('ur', ['ara', 'urd', 'eng'])).toBe('urd+ara');
    expect(tesseractLangs('fa', ['ara'])).toBe('ara');
    expect(tesseractLangs('ar', ['eng', 'osd'])).toBe('eng');
    expect(tesseractLangs(null, ['ara'])).toBe('ara');
  });

  it('scores a text layer by how much of it OCR confirms, ignoring diacritics', () => {
    expect(agreement('قَالَ رَسُولُ اللهِ', 'قال رسول الله')).toBe(1);
    expect(agreement('ق ال ر س ول', 'قال رسول')).toBe(0);
    expect(agreement('', 'قال')).toBe(0);
  });
});

describe('registering', () => {
  it('refuses files that are not PDFs and stores the same file once', async () => {
    await expect(
      registerPdf(db, storage, { bookId, file: Buffer.from('hello'), language: 'ar' }),
    ).rejects.toThrow(/Not a PDF/);
    const file = await fixture('kafi-text.pdf');
    const a = await registerPdf(db, storage, { bookId, file, language: 'ar' });
    const b = await registerPdf(db, storage, { bookId, file, language: 'ar' });
    expect(a.existing).toBe(false);
    expect(b).toMatchObject({ id: a.id, existing: true });
    expect((await storage.get(`pdf-src/${a.checksum}.pdf`))!.length).toBe(file.length);
  });
});

/** Stub tools: a good text layer on every page; OCR agrees with it. */
function stubTools(pages: string[], opts: { ocr?: boolean } = {}): PdfTools & { ocrCalls: number } {
  const t = {
    ocrCalls: 0,
    pages: async () => pages.length,
    text: async (_f: string, p: number) => pages[p - 1]!,
    render: async (_f: string, _p: number, out: string) => {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(`${out}.img`, 'x');
      return `${out}.img`;
    },
    ocr: async () => {
      t.ocrCalls++;
      return { text: pages.join('\n'), lines: [], confidence: 0.9, words: 10 };
    },
    ocrEngine: async () => (opts.ocr === false ? null : 'stub-ocr'),
    ocrLangs: async () => (opts.ocr === false ? [] : ['ara']),
  };
  return t;
}

describe('ingestion with stubbed tools', () => {
  const page = (n: number) =>
    `عنوان الكتاب\nحدثنا محمد بن يعقوب عن علي بن ابراهيم عن ابيه في الصفحة رقم ${n}\n${n}`;

  it('uses a text layer that OCR confirms: no OCR pages, nothing to review', async () => {
    const reg = await registerPdf(db, storage, {
      bookId,
      file: Buffer.from('%PDF-1.4 stub one'),
      language: 'ar',
    });
    const tools = stubTools([page(1), page(2), page(3)]);
    const r = await ingestPdf(db, reg.id, { storage, tools });
    expect(r).toMatchObject({ status: 'indexed', pages: 3, textLayerPages: 3, ocrPages: 0 });
    expect(r.textLayerAgreement).toBe(1);
    expect(tools.ocrCalls).toBe(2); // the two sample pages only
    const rows = await db
      .select()
      .from(schema.pdfPages)
      .where(eq(schema.pdfPages.pdfId, reg.id))
      .orderBy(schema.pdfPages.pageNo);
    expect(rows.map((x) => [x.ocrEngine, x.reviewStatus])).toEqual([
      ['text-layer', 'approved'],
      ['text-layer', 'approved'],
      ['text-layer', 'approved'],
    ]);
    // Running head and page number are kept on the page but not in the search text or chunks.
    expect(rows[0]!.ocrText).toContain('عنوان الكتاب');
    expect(rows[0]!.ocrTextNorm).not.toContain('عنوان');
    const chunks = (await db.execute(
      sql`select content, citation from chunks where entity_type = 'pdf_page' and entity_id = ${rows[1]!.id}`,
    )) as unknown as { content: string; citation: Record<string, unknown> }[];
    expect(chunks[0]!.content).toMatch(/^حدثنا/);
    expect(chunks[0]!.citation).toMatchObject({
      bookSlug: 'pdf-fixture',
      page: 2,
      url: `/pdf/${reg.id}?page=2`,
    });
    expect(await storage.get(rows[0]!.imageR2Key!)).not.toBeNull();
    expect(await storage.get(rows[0]!.thumbR2Key!)).not.toBeNull();
  });

  it('fails clearly when a scan needs OCR and no engine is installed', async () => {
    const reg = await registerPdf(db, storage, {
      bookId,
      file: Buffer.from('%PDF-1.4 stub two'),
      language: 'ar',
    });
    await expect(
      ingestPdf(db, reg.id, { storage, tools: stubTools(['', ''], { ocr: false }) }),
    ).rejects.toThrow(/no OCR engine/);
    const [f] = await db.select().from(schema.pdfFiles).where(eq(schema.pdfFiles.id, reg.id));
    expect(f).toMatchObject({ ingestStatus: 'failed' });
    expect(f!.ingestLog.at(-1)!.msg).toMatch(/failed/);
  });
});

describe.skipIf(!TOOLS)('ingestion with poppler and Tesseract (fixtures)', () => {
  it('OCRs a scan: page images, per-line confidence, low-confidence pages to review', async () => {
    const reg = await registerPdf(db, storage, {
      bookId,
      file: await fixture('kafi-scan.pdf'),
      language: 'ar',
    });
    const r = await ingestPdf(db, reg.id, { storage, tools: systemTools });
    expect(r).toMatchObject({ pages: 2, ocrPages: 2, textLayerPages: 0, status: 'review' });
    const [p1] = await db
      .select()
      .from(schema.pdfPages)
      .where(sql`${schema.pdfPages.pdfId} = ${reg.id} and ${schema.pdfPages.pageNo} = 1`);
    expect(p1!.ocrEngine).toMatch(/^tesseract [\d.]+:ara$/);
    expect(p1!.ocrConfidence).toBeGreaterThan(0.3);
    expect(p1!.ocrLines!.length).toBeGreaterThan(3);
    expect(p1!.ocrTextNorm).toContain('ابيه عن الحسن بن ابي الحسين');
    expect(p1!.ocrTextNorm).not.toContain('الجزء الاول'); // running head
    expect(p1!.reviewStatus).toBe('pending');
    const img = await storage.get(p1!.imageR2Key!);
    expect(img!.subarray(0, 2).toString('hex')).toBe('ffd8'); // JPEG
  });

  it('notices a garbled text layer and OCRs instead', async () => {
    const reg = await registerPdf(db, storage, {
      bookId,
      file: await fixture('kafi-text.pdf'),
      language: 'ar',
    });
    const r = await ingestPdf(db, reg.id, { storage, tools: systemTools });
    expect(r.textLayerAgreement).toBeLessThan(0.75);
    expect(r).toMatchObject({ ocrPages: 2, textLayerPages: 0 });
    const [f] = await db.select().from(schema.pdfFiles).where(eq(schema.pdfFiles.id, reg.id));
    expect(f!.hasTextLayer).toBe(true);
    expect(f!.ingestLog.map((l) => l.msg).join('\n')).toMatch(/garbled, running OCR instead/);
  });

  it('keeps a reviewer’s correction when the PDF is ingested again', async () => {
    const [f] = await db
      .select()
      .from(schema.pdfFiles)
      .where(
        eq(
          schema.pdfFiles.r2Key,
          `pdf-src/${(await registerPdf(db, storage, { bookId, file: await fixture('kafi-scan.pdf'), language: 'ar' })).checksum}.pdf`,
        ),
      );
    const [user] = await db
      .insert(schema.users)
      .values({ email: 'reviewer-pdf@example.org', name: 'R', role: 'reviewer' })
      .returning({ id: schema.users.id });
    await db
      .update(schema.pdfPages)
      .set({
        ocrText: 'نص مصحح',
        reviewStatus: 'approved',
        reviewedBy: user!.id,
        reviewedAt: new Date(),
      })
      .where(sql`${schema.pdfPages.pdfId} = ${f!.id} and ${schema.pdfPages.pageNo} = 1`);
    await refreshPdfText(db, f!.id);
    const r = await ingestPdf(db, f!.id, { storage, tools: systemTools });
    const [p1] = await db
      .select()
      .from(schema.pdfPages)
      .where(sql`${schema.pdfPages.pdfId} = ${f!.id} and ${schema.pdfPages.pageNo} = 1`);
    expect(p1).toMatchObject({ ocrText: 'نص مصحح', reviewStatus: 'approved' });
    expect(p1!.ocrTextNorm).toBe('نص مصحح');
    // Page 2 is still below the threshold, so the PDF stays in review.
    expect(r.status).toBe('review');
  });
});
