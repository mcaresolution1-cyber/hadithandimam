import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq, schema, sql, type Db } from '@hl/db';
import { normalizeArabic } from '@hl/shared';
import { sha256, type Storage } from '@hl/storage';
import {
  TEXT_LAYER_MIN_AGREEMENT,
  agreement,
  cleanPageText,
  letterCount,
  stripRunningHeads,
  tesseractLangs,
  type OcrLine,
} from './text.js';
import { systemTools, type PdfTools } from './tools.js';

/**
 * PDF ingestion (spec §6): store the original, use the text layer when it is real, OCR the rest
 * page by page, keep page images and per-line confidence, strip running heads for search, chunk
 * per page with citations, and send low-confidence pages to the review queue. Re-running is safe:
 * pages a reviewer has corrected keep their text.
 */
export interface IngestOptions {
  storage: Storage;
  tools?: PdfTools;
  /** Pages whose OCR confidence is below this wait in the review queue. */
  reviewThreshold?: number;
  concurrency?: number;
  dpi?: { display: number; thumb: number; ocr: number };
  log?: (msg: string) => void;
}

export interface IngestResult {
  pdfId: number;
  status: 'indexed' | 'review' | 'failed';
  pages: number;
  textLayerPages: number;
  ocrPages: number;
  lowConfidencePages: number;
  textLayerAgreement: number | null;
  bookSlug: string;
}

export const DEFAULT_REVIEW_THRESHOLD = 0.85;
const MIN_LETTERS = 30;
const MAX_LOG = 60;

export interface RegisterInput {
  bookId: number;
  volumeId?: number | null;
  file: Uint8Array;
  language: string;
  license?: string | null;
  edition?: string | null;
  publisher?: string | null;
  translator?: string | null;
  uploadedBy?: string | null;
}

/** Stores the original (keyed by its SHA-256, so the same file is stored once) and queues it. */
export async function registerPdf(db: Db, storage: Storage, input: RegisterInput) {
  if (Buffer.from(input.file.subarray(0, 5)).toString('latin1') !== '%PDF-')
    throw new Error('Not a PDF file');
  const checksum = sha256(input.file);
  const [existing] = await db
    .select({ id: schema.pdfFiles.id })
    .from(schema.pdfFiles)
    .where(and(eq(schema.pdfFiles.bookId, input.bookId), eq(schema.pdfFiles.checksum, checksum)));
  if (existing) return { id: existing.id, checksum, existing: true };
  const r2Key = `pdf-src/${checksum}.pdf`;
  if (!(await storage.get(r2Key))) await storage.put(r2Key, input.file, 'application/pdf');
  const [row] = await db
    .insert(schema.pdfFiles)
    .values({
      bookId: input.bookId,
      volumeId: input.volumeId ?? null,
      r2Key,
      checksum,
      language: input.language,
      license: input.license ?? null,
      edition: input.edition ?? null,
      publisher: input.publisher ?? null,
      translator: input.translator ?? null,
      uploadedBy: input.uploadedBy ?? null,
      ingestStatus: 'queued',
      ingestLog: [{ at: new Date().toISOString(), msg: `stored ${r2Key}` }],
    })
    .returning({ id: schema.pdfFiles.id });
  return { id: row!.id, checksum, existing: false };
}

async function appendLog(db: Db, id: number, lines: string[]) {
  const entries = lines.map((msg) => ({ at: new Date().toISOString(), msg }));
  await db.execute(sql`update pdf_files set ingest_log = (
      select coalesce(jsonb_agg(e order by n), '[]'::jsonb) from (
        select e, n from jsonb_array_elements(ingest_log || ${JSON.stringify(entries)}::jsonb)
          with ordinality as x(e, n)
        order by n desc limit ${MAX_LOG}) t)
    where id = ${id}`);
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]!);
    }),
  );
}

interface PageOut {
  pageNo: number;
  text: string;
  engine: string;
  confidence: number | null;
  lines: OcrLine[] | null;
  review: 'pending' | 'approved';
  imageKey: string;
  thumbKey: string;
}

export async function ingestPdf(db: Db, pdfId: number, opts: IngestOptions): Promise<IngestResult> {
  const tools = opts.tools ?? systemTools;
  const threshold = opts.reviewThreshold ?? DEFAULT_REVIEW_THRESHOLD;
  const dpi = opts.dpi ?? { display: 150, thumb: 24, ocr: 300 };
  const lines: string[] = [];
  const say = (m: string) => {
    lines.push(m);
    opts.log?.(m);
  };
  const [pdf] = await db.select().from(schema.pdfFiles).where(eq(schema.pdfFiles.id, pdfId));
  if (!pdf) throw new Error(`PDF ${pdfId} not found`);
  const [book] = await db.select().from(schema.books).where(eq(schema.books.id, pdf.bookId));
  const setStatus = (ingestStatus: 'extracting' | 'ocr' | 'review' | 'indexed' | 'failed') =>
    db.update(schema.pdfFiles).set({ ingestStatus }).where(eq(schema.pdfFiles.id, pdfId));

  const dir = await mkdtemp(join(tmpdir(), 'hl-pdf-'));
  try {
    await db
      .update(schema.pdfFiles)
      .set({ ingestStatus: 'extracting', ingestError: null })
      .where(eq(schema.pdfFiles.id, pdfId));
    const bytes = await opts.storage.get(pdf.r2Key);
    if (!bytes) throw new Error(`Original missing from storage: ${pdf.r2Key}`);
    const checksum = sha256(bytes);
    if (pdf.checksum && pdf.checksum !== checksum)
      throw new Error('Stored file does not match its checksum');
    const file = join(dir, 'in.pdf');
    await writeFile(file, bytes);
    const pageCount = await tools.pages(file);
    say(`${pageCount} pages, ${(bytes.length / 1024 / 1024).toFixed(1)} MB`);

    // 1) Text layer, and whether it can be trusted.
    const layer: string[] = [];
    for (let p = 1; p <= pageCount; p++) layer.push(cleanPageText(await tools.text(file, p)));
    const withText = layer.filter((t) => letterCount(t) >= MIN_LETTERS).length;
    const hasTextLayer = withText > 0 && withText / pageCount >= 0.5;
    const engine = await tools.ocrEngine();
    const installed = engine ? await tools.ocrLangs() : [];
    const langs = tesseractLangs(pdf.language, installed);
    let textLayerAgreement: number | null = null;
    let useLayer = hasTextLayer;
    if (hasTextLayer && engine && langs) {
      // OCR the two fullest pages and compare: a garbled layer disagrees with what is printed.
      const sample = layer
        .map((t, i) => ({ i, n: letterCount(t) }))
        .filter((x) => x.n >= MIN_LETTERS) // pages without a text layer are OCR'd anyway
        .sort((a, b) => b.n - a.n)
        .slice(0, 2);
      const scores: number[] = [];
      for (const s of sample) {
        const img = await tools.render(file, s.i + 1, join(dir, `check-${s.i + 1}`), {
          dpi: dpi.ocr,
          format: 'png',
          gray: true,
        });
        scores.push(agreement(layer[s.i]!, (await tools.ocr(img, langs)).text));
      }
      textLayerAgreement = Math.round((Math.min(...scores) || 0) * 1000) / 1000;
      useLayer = textLayerAgreement >= TEXT_LAYER_MIN_AGREEMENT;
      say(
        `text layer on ${withText}/${pageCount} pages; agreement with OCR ${textLayerAgreement}: ${useLayer ? 'using it' : 'garbled, running OCR instead'}`,
      );
    } else if (hasTextLayer) {
      say(`text layer on ${withText}/${pageCount} pages; no OCR engine to check it, using it`);
    } else say('no usable text layer: scanned');
    if (!useLayer && !engine) throw new Error('This PDF needs OCR and no OCR engine is installed');

    // 2) Images, and OCR where the text layer is not used.
    const needsOcr = (i: number) => !useLayer || letterCount(layer[i]!) < MIN_LETTERS;
    if (layer.some((_, i) => needsOcr(i))) {
      await setStatus('ocr');
      say(`OCR with ${engine} (${langs})`);
    }
    const prefix = `pdf/${pdfId}/${checksum.slice(0, 12)}`;
    const out: PageOut[] = [];
    await pool(
      Array.from({ length: pageCount }, (_, i) => i),
      opts.concurrency ?? Math.max(1, Math.min(4, cpus().length - 1)),
      async (i) => {
        const p = i + 1;
        const base = join(dir, `p${p}`);
        const display = await tools.render(file, p, `${base}-d`, {
          dpi: dpi.display,
          format: 'jpeg',
          quality: 78,
        });
        const thumb = await tools.render(file, p, `${base}-t`, {
          dpi: dpi.thumb,
          format: 'jpeg',
          quality: 70,
        });
        const imageKey = `${prefix}/p${p}.jpg`;
        const thumbKey = `${prefix}/t${p}.jpg`;
        await opts.storage.put(imageKey, await readFile(display), 'image/jpeg');
        await opts.storage.put(thumbKey, await readFile(thumb), 'image/jpeg');
        if (!needsOcr(i)) {
          out.push({
            pageNo: p,
            text: layer[i]!,
            engine: 'text-layer',
            confidence: null,
            lines: null,
            review: 'approved',
            imageKey,
            thumbKey,
          });
          return;
        }
        const img = await tools.render(file, p, `${base}-o`, {
          dpi: dpi.ocr,
          format: 'png',
          gray: true,
        });
        const r = await tools.ocr(img, langs);
        out.push({
          pageNo: p,
          text: r.text,
          engine: `${engine}:${langs}`,
          confidence: r.confidence,
          lines: r.lines,
          review: 'pending',
          imageKey,
          thumbKey,
        });
      },
    );
    out.sort((a, b) => a.pageNo - b.pageNo);

    // 3) Pages. A page a reviewer has saved keeps its text and status.
    for (const pg of out) {
      await db
        .insert(schema.pdfPages)
        .values({
          pdfId,
          pageNo: pg.pageNo,
          imageR2Key: pg.imageKey,
          thumbR2Key: pg.thumbKey,
          ocrText: pg.text,
          ocrTextNorm: normalizeArabic(pg.text),
          ocrEngine: pg.engine,
          ocrConfidence: pg.confidence,
          ocrLines: pg.lines,
          reviewStatus: pg.review,
        })
        .onConflictDoUpdate({
          target: [schema.pdfPages.pdfId, schema.pdfPages.pageNo],
          set: {
            imageR2Key: sql`excluded.image_r2_key`,
            thumbR2Key: sql`excluded.thumb_r2_key`,
            ocrText: sql`case when pdf_pages.reviewed_by is null then excluded.ocr_text else pdf_pages.ocr_text end`,
            ocrEngine: sql`case when pdf_pages.reviewed_by is null then excluded.ocr_engine else pdf_pages.ocr_engine end`,
            ocrConfidence: sql`case when pdf_pages.reviewed_by is null then excluded.ocr_confidence else pdf_pages.ocr_confidence end`,
            ocrLines: sql`case when pdf_pages.reviewed_by is null then excluded.ocr_lines else pdf_pages.ocr_lines end`,
            reviewStatus: sql`case when pdf_pages.reviewed_by is null then excluded.review_status else pdf_pages.review_status end`,
          },
        });
    }
    await db.execute(sql`delete from pdf_pages where pdf_id = ${pdfId} and page_no > ${pageCount}`);
    await refreshPdfText(db, pdfId);

    // 4) Status: pages below the threshold wait for review; the rest is readable and searchable.
    const low = out.filter((p) => p.confidence != null && p.confidence < threshold).length;
    const [pending] = (await db.execute(
      sql`select count(*)::int as n from pdf_pages where pdf_id = ${pdfId} and review_status = 'pending'
            and reviewed_by is null and coalesce(ocr_confidence, 0) < ${threshold}`,
    )) as unknown as { n: number }[];
    const status = (pending?.n ?? 0) > 0 ? 'review' : 'indexed';
    const ocrPages = out.filter((p) => p.engine !== 'text-layer').length;
    say(
      `done: ${pageCount - ocrPages} text-layer pages, ${ocrPages} OCR pages, ${low} below confidence ${threshold}`,
    );
    await db
      .update(schema.pdfFiles)
      .set({
        pages: pageCount,
        hasTextLayer,
        checksum,
        ingestStatus: status,
        ingestedAt: new Date(),
      })
      .where(eq(schema.pdfFiles.id, pdfId));
    await appendLog(db, pdfId, lines);
    return {
      pdfId,
      status,
      pages: pageCount,
      textLayerPages: pageCount - ocrPages,
      ocrPages,
      lowConfidencePages: low,
      textLayerAgreement,
      bookSlug: book!.slug,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    say(`failed: ${msg}`);
    await db
      .update(schema.pdfFiles)
      .set({ ingestStatus: 'failed', ingestError: msg.slice(0, 2000) })
      .where(eq(schema.pdfFiles.id, pdfId));
    await appendLog(db, pdfId, lines);
    throw e;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Recomputes what derives from page text: the normalised copy without running heads (search) and
 * one Ask chunk per page with its citation. Run after ingestion and after a reviewer edits a page.
 */
export async function refreshPdfText(db: Db, pdfId: number) {
  const rows = (await db.execute(
    sql`select p.id, p.page_no, p.ocr_text, f.language, f.book_id, b.slug, b.title_en, b.title_ar,
               v.number as volume
        from pdf_pages p join pdf_files f on f.id = p.pdf_id join books b on b.id = f.book_id
        left join volumes v on v.id = f.volume_id
        where p.pdf_id = ${pdfId} order by p.page_no`,
  )) as unknown as {
    id: number;
    page_no: number;
    ocr_text: string | null;
    language: string | null;
    slug: string;
    title_en: string | null;
    title_ar: string;
    volume: number | null;
  }[];
  const body = stripRunningHeads(rows.map((r) => r.ocr_text ?? ''));
  await db.execute(
    sql`delete from chunks where entity_type = 'pdf_page' and entity_id in (select id from pdf_pages where pdf_id = ${pdfId})`,
  );
  for (const [i, r] of rows.entries()) {
    const text = body[i]!;
    await db
      .update(schema.pdfPages)
      .set({ ocrTextNorm: normalizeArabic(text) })
      .where(eq(schema.pdfPages.id, r.id));
    if (letterCount(text) < 3) continue;
    await db.insert(schema.chunks).values({
      entityType: 'pdf_page',
      entityId: r.id,
      lang: r.language ?? 'ar',
      content: text,
      citation: {
        book: r.title_en ?? r.title_ar,
        bookSlug: r.slug,
        ...(r.volume ? { volume: r.volume } : {}),
        page: r.page_no,
        url: `/pdf/${pdfId}?page=${r.page_no}`,
      },
    });
  }
}
