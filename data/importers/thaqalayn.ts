import { and, eq, inArray, schema, sql, type Db } from '@hl/db';
import { normalizeArabic, tidyApostrophes } from '@hl/shared';
import { bump, runJob, type ImportContext } from './lib/job.js';
import { combinedChecksum, fetchRaw, type FetchOptions } from './lib/raw.js';
import { splitIsnad } from './lib/isnad.js';
import { GRADE_LABEL_EN, parseGrading, type ParsedGrading } from './lib/grading.js';
import { inChunks, slugify, stripLeadingNumber } from './lib/text.js';
import { THAQALAYN_BOOKS } from './thaqalayn-meta.js';

export const THAQALAYN_API = process.env.THAQALAYN_API ?? 'https://api.thaqalayn.com';
const SOURCE = 'thaqalayn';

// ---- API shapes (api.thaqalayn.com) ----
export interface TqBookListItem {
  id: number;
  version: number;
  name: string;
  alt_title: string;
  author: string;
  translator: string;
}
export interface TqHadith {
  id: number;
  number: number;
  content: string;
  language: 'AR' | 'EN' | string;
  grades?: string[];
  gradingWithReferences?: string | null;
  comments?: unknown[];
}
export interface TqChapter {
  id: number;
  name: string;
  number: number;
  hadiths: TqHadith[];
}
export interface TqSection {
  id: number;
  name: string;
  sectionNumber: number;
  chapters: TqChapter[];
}
export interface TqVolumeExport {
  sections: TqSection[];
}

/** Where a Thaqalayn "book" (really a volume) lands in our catalogue. */
export function placeVolume(item: TqBookListItem) {
  const meta = THAQALAYN_BOOKS[item.id];
  if (meta) return meta;
  const m = /^(.*?)\s*-\s*Volume\s+(\d+)\s*$/i.exec(item.name);
  const base = m ? m[1]! : item.name;
  const author = item.author.split(/\s+/).pop() ?? '';
  return {
    slug: slugify(`${base} ${author}`),
    volume: m ? Number(m[2]) : 1,
    titleAr: null as string | null,
    category: 'hadith' as const,
  };
}

const bookTitleEn = (item: TqBookListItem) => item.name.replace(/\s*-\s*Volume\s+\d+\s*$/i, '');

/** Pairs Arabic and English rows that share a number within a chapter. */
export function pairChapter(ch: TqChapter) {
  const byNo = new Map<number, { ar?: TqHadith; en?: TqHadith }>();
  for (const h of ch.hadiths) {
    // A few source rows have null or empty content; they are skipped (and counted by the caller).
    if (typeof h.content !== 'string' || !h.content.trim()) continue;
    if (h.language !== 'AR' && h.language !== 'EN') continue;
    const slot = byNo.get(h.number) ?? {};
    if (h.language === 'AR' && !slot.ar) slot.ar = h;
    else if (h.language === 'EN' && !slot.en) slot.en = h;
    byNo.set(h.number, slot);
  }
  return [...byNo.entries()].sort((a, b) => a[0] - b[0]);
}

function gradingsOf(pair: { ar?: TqHadith; en?: TqHadith }): ParsedGrading[] {
  const raw = [
    ...(pair.en?.grades ?? []),
    ...(pair.ar?.grades ?? []),
    ...(pair.ar?.gradingWithReferences ?? '').split('<>'),
    ...(pair.en?.gradingWithReferences ?? '').split('<>'),
  ].filter((s) => s && s.trim());
  const seen = new Map<string, ParsedGrading>();
  for (const s of raw) {
    const g = parseGrading(s);
    if (g && !seen.has(g.grader)) seen.set(g.grader, g);
  }
  return [...seen.values()];
}

export async function fetchBookList(opts: FetchOptions = {}): Promise<TqBookListItem[]> {
  const { body } = await fetchRaw(SOURCE, 'books.json', `${THAQALAYN_API}/books`, opts);
  return (JSON.parse(body.toString('utf8')) as { books: TqBookListItem[] }).books;
}

export async function fetchVolume(id: number, opts: FetchOptions = {}) {
  const { body, sha256 } = await fetchRaw(
    SOURCE,
    `book-${id}.json`,
    `${THAQALAYN_API}/book/${id}`,
    opts,
  );
  return { data: JSON.parse(body.toString('utf8')) as TqVolumeExport, sha256 };
}

async function upsertAuthor(db: Db, nameEn: string): Promise<number> {
  const [found] = await db
    .select({ id: schema.authors.id })
    .from(schema.authors)
    .where(eq(schema.authors.nameEn, nameEn));
  if (found) return found.id;
  const [row] = await db
    .insert(schema.authors)
    .values({ nameEn })
    .returning({ id: schema.authors.id });
  return row!.id;
}

const graderCache = new Map<string, number>();
async function graderId(db: Db, g: ParsedGrading): Promise<number> {
  const cached = graderCache.get(g.grader);
  if (cached) return cached;
  const [row] = await db
    .insert(schema.graders)
    .values({ nameEn: g.grader, workTitle: g.work })
    .onConflictDoUpdate({
      target: schema.graders.nameEn,
      set: { workTitle: sql`coalesce(${schema.graders.workTitle}, excluded.work_title)` },
    })
    .returning({ id: schema.graders.id });
  graderCache.set(g.grader, row!.id);
  return row!.id;
}

/** Imports one Thaqalayn volume export. Idempotent: everything upserts on natural keys. */
export async function importVolume(
  ctx: ImportContext,
  item: TqBookListItem,
  data: TqVolumeExport,
  sourceId: number,
) {
  const { db, stats } = ctx;
  const place = placeVolume(item);
  const authorId = await upsertAuthor(db, item.author);

  const [book] = await db
    .insert(schema.books)
    .values({
      slug: place.slug,
      titleEn: bookTitleEn(item),
      titleAr: place.titleAr,
      authorId,
      category: place.category,
      kind: 'structured',
      sourceId,
      license: 'CC BY 4.0',
      status: 'published',
      descriptionMd: `${(item.alt_title ?? item.name).replace(/\s*-\s*Volume\s+\d+\s*$/i, '')}. English translation by ${item.translator}.`,
      externalIds: { thaqalayn: item.id },
    })
    .onConflictDoUpdate({
      target: schema.books.slug,
      set: {
        titleEn: bookTitleEn(item),
        titleAr: sql`coalesce(excluded.title_ar, ${schema.books.titleAr})`,
        authorId,
        sourceId,
      },
    })
    .returning({ id: schema.books.id });
  const bookId = book!.id;

  const [vol] = await db
    .insert(schema.volumes)
    .values({
      bookId,
      number: place.volume,
      titleEn: `Volume ${place.volume}`,
      externalIds: {
        thaqalayn: item.id,
        thaqalaynVersion: item.version,
        translator: item.translator,
      },
    })
    .onConflictDoUpdate({
      target: [schema.volumes.bookId, schema.volumes.number],
      set: {
        externalIds: {
          thaqalayn: item.id,
          thaqalaynVersion: item.version,
          translator: item.translator,
        },
      },
    })
    .returning({ id: schema.volumes.id });
  const volumeId = vol!.id;

  for (const sec of data.sections) {
    const [s] = await db
      .insert(schema.sections)
      .values({ volumeId, number: sec.sectionNumber, titleEn: tidyApostrophes(sec.name) })
      .onConflictDoUpdate({
        target: [schema.sections.volumeId, schema.sections.number],
        set: { titleEn: tidyApostrophes(sec.name) },
      })
      .returning({ id: schema.sections.id });
    bump(stats, 'sections');

    // Chapters are numbered by position: Thaqalayn numbers can repeat within a section.
    for (const [chIndex, ch] of sec.chapters.entries()) {
      const chExt = { thaqalayn: ch.id, thaqalaynNumber: ch.number };
      const [c] = await db
        .insert(schema.chapters)
        .values({
          sectionId: s!.id,
          number: chIndex + 1,
          titleEn: tidyApostrophes(ch.name),
          externalIds: chExt,
        })
        .onConflictDoUpdate({
          target: [schema.chapters.sectionId, schema.chapters.number],
          set: { titleEn: tidyApostrophes(ch.name), externalIds: chExt },
        })
        .returning({ id: schema.chapters.id });
      bump(stats, 'chapters');

      const pairs = pairChapter(ch);
      bump(
        stats,
        'skipped_empty',
        ch.hadiths.filter((h) => typeof h.content !== 'string' || !h.content.trim()).length,
      );
      const rows = [];
      for (const [no, pair] of pairs) {
        if (!pair.ar) {
          bump(stats, 'skipped_no_arabic');
          continue;
        }
        const full = stripLeadingNumber(pair.ar.content);
        const split = splitIsnad(full);
        const path = `${item.id}/${sec.sectionNumber}/${ch.number}/${no}`;
        rows.push({
          pair,
          split,
          values: {
            chapterId: c!.id,
            number: no,
            isnadAr: split.isnad,
            matnAr: split.matn,
            textArFull: full,
            textArNorm: normalizeArabic(full),
            sourceRef: {
              url: `https://thaqalayn.net/hadith/${path}`,
              isnadSplit: split.isnad ? 'heuristic' : 'none',
            },
            externalIds: {
              thaqalayn: path,
              thaqalaynArId: pair.ar.id,
              ...(pair.en ? { thaqalaynEnId: pair.en.id } : {}),
            },
          },
        });
      }
      if (!rows.length) continue;

      const inserted = await db
        .insert(schema.hadith)
        .values(rows.map((r) => r.values))
        .onConflictDoUpdate({
          target: [schema.hadith.chapterId, schema.hadith.number],
          set: {
            isnadAr: sql`excluded.isnad_ar`,
            matnAr: sql`excluded.matn_ar`,
            textArFull: sql`excluded.text_ar_full`,
            textArNorm: sql`excluded.text_ar_norm`,
            sourceRef: sql`excluded.source_ref`,
            externalIds: sql`excluded.external_ids`,
          },
        })
        .returning({ id: schema.hadith.id, number: schema.hadith.number });
      bump(stats, 'hadith', inserted.length);
      const idByNo = new Map(inserted.map((h) => [h.number, h.id]));

      // English translations (published by the named translator).
      const tr = rows
        .filter((r) => r.pair.en?.content?.trim())
        .map((r) => ({
          entityType: 'hadith' as const,
          entityId: idByNo.get(r.values.number)!,
          lang: 'en',
          text: tidyApostrophes(stripLeadingNumber(r.pair.en!.content)),
          translator: item.translator,
          origin: 'published' as const,
          reviewStatus: 'approved' as const,
          sourceId,
        }));
      if (tr.length) {
        await db
          .insert(schema.translations)
          .values(tr)
          .onConflictDoUpdate({
            target: [
              schema.translations.entityType,
              schema.translations.entityId,
              schema.translations.lang,
              schema.translations.translator,
              schema.translations.origin,
            ],
            set: { text: sql`excluded.text` },
          });
        bump(stats, 'translations_en', tr.length);
      }

      // Gradings.
      const gradeRows = [];
      for (const r of rows) {
        for (const g of gradingsOf(r.pair)) {
          gradeRows.push({
            hadithId: idByNo.get(r.values.number)!,
            graderId: await graderId(db, g),
            gradeAr: g.gradeAr,
            gradeEn: g.gradeCode ? GRADE_LABEL_EN[g.gradeCode] : null,
            gradeCode: g.gradeCode,
            reference: [g.work, g.reference].filter(Boolean).join(' ') || null,
          });
        }
      }
      if (gradeRows.length) {
        await db
          .insert(schema.gradings)
          .values(gradeRows)
          .onConflictDoUpdate({
            target: [schema.gradings.hadithId, schema.gradings.graderId],
            set: {
              gradeAr: sql`excluded.grade_ar`,
              gradeEn: sql`excluded.grade_en`,
              gradeCode: sql`excluded.grade_code`,
              reference: sql`excluded.reference`,
            },
          });
        bump(stats, 'gradings', gradeRows.length);
      }

      // Isnad links: replace the chain for these hadith (raw names, resolved to narrators later).
      const ids = [...idByNo.values()];
      await db.delete(schema.isnadLinks).where(inArray(schema.isnadLinks.hadithId, ids));
      const links = rows.flatMap((r) =>
        r.split.narrators.map((name, i) => ({
          hadithId: idByNo.get(r.values.number)!,
          position: i + 1,
          rawNameAr: name,
        })),
      );
      await inChunks(links, 1000, async (chunk) => {
        await db.insert(schema.isnadLinks).values(chunk);
      });
      bump(stats, 'isnad_links', links.length);
    }
  }
  await db
    .update(schema.books)
    .set({ contentVersion: sql`${schema.books.contentVersion} + 1` })
    .where(and(eq(schema.books.id, bookId)));
}

export interface ThaqalaynOptions extends FetchOptions {
  /** Our book slug, e.g. "al-kafi". */
  book?: string;
  volume?: number;
  /** Thaqalayn ids to import (overrides book/volume). */
  ids?: number[];
  quiet?: boolean;
}

export function selectVolumes(list: TqBookListItem[], opts: ThaqalaynOptions) {
  return list.filter((item) => {
    if (opts.ids?.length) return opts.ids.includes(item.id);
    const place = placeVolume(item);
    if (opts.book && place.slug !== opts.book) return false;
    if (opts.volume && place.volume !== opts.volume) return false;
    return true;
  });
}

export async function importThaqalayn(db: Db, opts: ThaqalaynOptions = {}) {
  return runJob(
    db,
    {
      sourceKey: SOURCE,
      kind: 'thaqalayn',
      params: { ...opts, fetchImpl: undefined },
      quiet: opts.quiet,
    },
    async (ctx) => {
      const [source] = await db.select().from(schema.sources).where(eq(schema.sources.key, SOURCE));
      const list = await fetchBookList(opts);
      const chosen = selectVolumes(list, opts);
      if (!chosen.length)
        throw new Error(
          `No Thaqalayn volumes match ${JSON.stringify({ book: opts.book, volume: opts.volume })}`,
        );
      const sums: string[] = [];
      for (const item of chosen) {
        const { data, sha256 } = await fetchVolume(item.id, opts);
        sums.push(sha256);
        ctx.log(`importing #${item.id} ${item.name}`);
        await importVolume(ctx, item, data, source!.id);
        bump(ctx.stats, 'volumes');
      }
      ctx.log(`done: ${JSON.stringify(ctx.stats)}`);
      return { checksum: combinedChecksum(sums) };
    },
  );
}
