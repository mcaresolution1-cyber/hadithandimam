import { and, eq, inArray, ne, schema, sql, type Db } from '@hl/db';
import { normalizeArabic } from '@hl/shared';
import { bump, runJob, sourceByKey, type ImportContext } from './lib/job.js';
import { combinedChecksum, fetchRaw, type FetchOptions } from './lib/raw.js';
import { splitIsnad } from './lib/isnad.js';
import { GRADE_LABEL_EN, gradeCode } from './lib/grading.js';
import { inChunks, stripLeadingNumber } from './lib/text.js';

/*
 * Thaqalayn books that thaqalayn.net publishes but api.thaqalayn.com does not serve (Man La
 * Yahduruh al-Faqih, Tahdhib al-Ahkam and three shorter works). They are fetched from
 * ThaqalaynAPI (thaqalayn-api.net), which mirrors thaqalayn.net, and published as Thaqalayn
 * content: source `thaqalayn`, every translation credited to its translator, every hadith
 * linked to its thaqalayn.net page. The owner decided this on 2026-12-23 (docs/data-licences.md).
 */
export const THAQALAYN_NET_API = process.env.THAQALAYN_NET_API ?? 'https://www.thaqalayn-api.net';
const FETCH_SOURCE = 'thaqalayn-api-net';
const CONTENT_SOURCE = 'thaqalayn';

export interface TqNetHadith {
  bookId: string;
  id: number;
  book: string;
  volume: string | number;
  category: string;
  categoryId: string | number;
  chapter: string;
  chapterInCategoryId: string | number;
  author: string;
  translator: string;
  englishText: string;
  arabicText: string;
  majlisiGrading?: string | null;
  behbudiGrading?: string | null;
  mohseniGrading?: string | null;
  gradingsFull?: TqNetFullGrading[] | null;
  URL: string;
}

export interface TqNetVolume {
  /** ThaqalaynAPI book id, e.g. "Man-La-Yahduruh-al-Faqih-Volume-1-Saduq". */
  apiId: string;
  volume: number;
}

export interface TqNetBook {
  slug: string;
  titleEn: string;
  titleAr: string;
  /** English name as `authors.name_en`, matching the names the main importer uses. */
  author: string;
  category: 'hadith';
  description: string;
  volumes: TqNetVolume[];
}

const vols = (base: string, n: number, suffix: string): TqNetVolume[] =>
  Array.from({ length: n }, (_, i) => ({
    apiId: `${base}-Volume-${i + 1}-${suffix}`,
    volume: i + 1,
  }));

export const THAQALAYN_NET_BOOKS: TqNetBook[] = [
  {
    slug: 'man-la-yahduruhu-al-faqih',
    titleEn: 'Man La Yahduruhu al-Faqih',
    titleAr: 'من لا يحضره الفقيه',
    author: 'Shaykh Muhammad b. Ali al-Saduq',
    category: 'hadith',
    description: 'He who is without a Jurist, the second of the Four Books',
    volumes: vols('Man-La-Yahduruh-al-Faqih', 5, 'Saduq'),
  },
  {
    slug: 'tahdhib-al-ahkam',
    titleEn: 'Tahdhib al-Ahkam',
    titleAr: 'تهذيب الأحكام',
    author: 'Shaykh Muhammad b. al-Hasan al-Tusi',
    category: 'hadith',
    description: 'The Refinement of Laws, the third of the Four Books',
    volumes: vols('Tahdhib-al-Ahkam', 5, 'Tusi'),
  },
  {
    slug: 'kamal-al-din',
    titleEn: 'Kamal al-Din wa Tamam al-Nima',
    titleAr: 'كمال الدين وتمام النعمة',
    author: 'Shaykh Muhammad b. Ali al-Saduq',
    category: 'hadith',
    description: 'The Perfection of the Religion',
    volumes: [{ apiId: 'Kamal-al-Din-wa-Tamam-al-Nima-Saduq', volume: 1 }],
  },
  {
    slug: 'al-imama-wal-tabsira',
    titleEn: "Al-Imama wa'l-Tabsira min al-Hayra",
    titleAr: 'الإمامة والتبصرة من الحيرة',
    author: 'Ali b. Babawayh al-Qummi',
    category: 'hadith',
    description: 'Divine Leadership and Insight amidst Confusion',
    volumes: [{ apiId: 'Al-Imama-wa’l-Tabsira-min-al-Hayra-Babawayh', volume: 1 }],
  },
  {
    slug: 'fadail-al-ashhur-al-thalatha',
    titleEn: 'Fadail al-Ashhur al-Thalatha',
    titleAr: 'فضائل الأشهر الثلاثة',
    author: 'Shaykh Muhammad b. Ali al-Saduq',
    category: 'hadith',
    description: 'Merits of the Three Months',
    volumes: [{ apiId: 'Fadail-al-Ashhur-al-Thalatha-Saduq', volume: 1 }],
  },
];

/** The graders behind ThaqalaynAPI's three single-grade fields, named as in `graders`. */
const GRADERS = {
  majlisiGrading: 'Allamah Baqir al-Majlisi',
  behbudiGrading: 'Shaykh Baqir al-Behbudi',
  mohseniGrading: 'Shaykh Asif al-Mohseni',
} as const;

export interface TqNetGrading {
  grader: string;
  gradeAr: string;
  gradeEn?: string | null;
  reference?: string | null;
}

export interface TqNetFullGrading {
  author?: { name_en?: string | null } | null;
  grade_ar?: string | null;
  grade_en?: string | null;
  reference_en?: string | null;
}

/** Every grading of a hadith: `gradingsFull` first (it names the grader and the reference). */
export function gradingsOf(h: TqNetHadith): TqNetGrading[] {
  const out = new Map<string, TqNetGrading>();
  const full = h.gradingsFull;
  if (Array.isArray(full))
    for (const g of full) {
      const grader = g?.author?.name_en?.trim();
      const gradeAr = g?.grade_ar?.trim();
      if (grader && gradeAr && !out.has(grader))
        out.set(grader, {
          grader,
          gradeAr,
          gradeEn: g.grade_en?.trim() || null,
          reference: g.reference_en?.trim() || null,
        });
    }
  for (const [field, grader] of Object.entries(GRADERS)) {
    const v = h[field as keyof typeof GRADERS];
    const g = typeof v === 'string' ? v.trim() : '';
    if (g && g !== 'None' && !out.has(grader)) out.set(grader, { grader, gradeAr: g });
  }
  return [...out.values()];
}

export interface TqNetChapter {
  sectionNumber: number;
  sectionTitle: string;
  number: number;
  title: string;
  /** In source order; numbered 1..n within the chapter. */
  hadith: TqNetHadith[];
}

/**
 * Groups a volume's flat list into sections and chapters. Hadith are numbered by their order in
 * the chapter, not by the last segment of the thaqalayn.net URL, which repeats in a few chapters
 * of Kamal al-Din for different narrations.
 */
export function groupVolume(rows: TqNetHadith[]) {
  const chapters = new Map<string, TqNetChapter>();
  let skipped = 0;
  for (const h of [...rows].sort((a, b) => Number(a.id) - Number(b.id))) {
    if (typeof h.arabicText !== 'string' || !h.arabicText.trim()) {
      skipped++;
      continue;
    }
    const sec = Number(h.categoryId);
    const ch = Number(h.chapterInCategoryId);
    const key = `${sec}/${ch}`;
    let c = chapters.get(key);
    if (!c) {
      c = {
        sectionNumber: sec,
        sectionTitle: h.category,
        number: ch,
        title: h.chapter,
        hadith: [],
      };
      chapters.set(key, c);
    }
    c.hadith.push(h);
  }
  const list = [...chapters.values()].sort(
    (a, b) => a.sectionNumber - b.sectionNumber || a.number - b.number,
  );
  return { chapters: list, skipped };
}

export async function fetchTqNetVolume(apiId: string, opts: FetchOptions = {}) {
  const { body, sha256 } = await fetchRaw(
    FETCH_SOURCE,
    `${apiId}.json`,
    `${THAQALAYN_NET_API}/api/v2/${encodeURIComponent(apiId)}`,
    opts,
  );
  const rows = JSON.parse(body.toString('utf8')) as TqNetHadith[];
  if (!Array.isArray(rows) || !rows.length) throw new Error(`${apiId}: empty or not a list`);
  return { rows, sha256 };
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

/**
 * An earlier Arabic-only text edition (BooksCollection) may hold the slug. Thaqalayn's edition
 * takes the plain slug and the text edition moves to "<slug>-text", as for the other books both
 * sources provide (bookscollection-meta.ts). Idempotent.
 */
async function freeSlug(ctx: ImportContext, slug: string) {
  const moved = await ctx.db
    .update(schema.books)
    .set({ slug: `${slug}-text` })
    .where(and(eq(schema.books.slug, slug), ne(schema.books.kind, 'structured')))
    .returning({ id: schema.books.id });
  if (moved.length) {
    ctx.log(`moved the text edition of ${slug} to ${slug}-text`);
    bump(ctx.stats, 'text_editions_renamed', moved.length);
  }
}

const graderCache = new Map<string, number>();
async function graderId(db: Db, name: string): Promise<number> {
  const cached = graderCache.get(name);
  if (cached) return cached;
  const [row] = await db
    .insert(schema.graders)
    .values({ nameEn: name })
    .onConflictDoUpdate({ target: schema.graders.nameEn, set: { nameEn: sql`excluded.name_en` } })
    .returning({ id: schema.graders.id });
  graderCache.set(name, row!.id);
  return row!.id;
}

/** Imports one volume. Idempotent: everything upserts on natural keys. */
export async function importTqNetVolume(
  ctx: ImportContext,
  book: TqNetBook,
  vol: TqNetVolume,
  rows: TqNetHadith[],
  sourceId: number,
) {
  const { db, stats } = ctx;
  const translator = rows[0]!.translator;
  const tqNumber = Number(new URL(rows[0]!.URL).pathname.split('/')[2]);
  await freeSlug(ctx, book.slug);
  const authorId = await upsertAuthor(db, book.author);

  const [b] = await db
    .insert(schema.books)
    .values({
      slug: book.slug,
      titleEn: book.titleEn,
      titleAr: book.titleAr,
      authorId,
      category: book.category,
      kind: 'structured',
      sourceId,
      license: 'CC BY 4.0',
      status: 'published',
      descriptionMd: `${book.description}. English translation by ${translator}.`,
      externalIds: { thaqalaynNet: book.volumes.map((v) => v.apiId).join(',') },
    })
    .onConflictDoUpdate({
      target: schema.books.slug,
      set: { titleEn: book.titleEn, titleAr: book.titleAr, authorId, sourceId },
    })
    .returning({ id: schema.books.id });
  const bookId = b!.id;

  const volExt = { thaqalaynNet: tqNumber, thaqalaynApiNet: vol.apiId, translator };
  const [v] = await db
    .insert(schema.volumes)
    .values({
      bookId,
      number: vol.volume,
      titleEn: `Volume ${vol.volume}`,
      externalIds: volExt,
    })
    .onConflictDoUpdate({
      target: [schema.volumes.bookId, schema.volumes.number],
      set: { externalIds: volExt },
    })
    .returning({ id: schema.volumes.id });

  const { chapters, skipped } = groupVolume(rows);
  bump(stats, 'skipped_no_arabic', skipped);
  const sectionIds = new Map<number, number>();
  for (const ch of chapters) {
    let sectionId = sectionIds.get(ch.sectionNumber);
    if (!sectionId) {
      const [s] = await db
        .insert(schema.sections)
        .values({ volumeId: v!.id, number: ch.sectionNumber, titleEn: ch.sectionTitle })
        .onConflictDoUpdate({
          target: [schema.sections.volumeId, schema.sections.number],
          set: { titleEn: ch.sectionTitle },
        })
        .returning({ id: schema.sections.id });
      sectionId = s!.id;
      sectionIds.set(ch.sectionNumber, sectionId);
      bump(stats, 'sections');
    }
    const chExt = { thaqalaynNet: `${tqNumber}/${ch.sectionNumber}/${ch.number}` };
    const [c] = await db
      .insert(schema.chapters)
      .values({ sectionId, number: ch.number, titleEn: ch.title, externalIds: chExt })
      .onConflictDoUpdate({
        target: [schema.chapters.sectionId, schema.chapters.number],
        set: { titleEn: ch.title, externalIds: chExt },
      })
      .returning({ id: schema.chapters.id });
    bump(stats, 'chapters');

    const items = ch.hadith.map((h, i) => {
      const full = stripLeadingNumber(h.arabicText.trim());
      const split = splitIsnad(full);
      return {
        h,
        split,
        values: {
          chapterId: c!.id,
          number: i + 1,
          isnadAr: split.isnad,
          matnAr: split.matn,
          textArFull: full,
          textArNorm: normalizeArabic(full),
          sourceRef: {
            url: h.URL,
            via: 'thaqalayn-api.net',
            isnadSplit: split.isnad ? 'heuristic' : 'none',
          },
          externalIds: {
            thaqalaynNet: h.URL.split('/hadith/')[1] ?? h.URL,
            thaqalaynApiNet: `${h.bookId}:${h.id}`,
          },
        },
      };
    });

    const inserted = await db
      .insert(schema.hadith)
      .values(items.map((r) => r.values))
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

    const tr = items
      .filter((r) => r.h.englishText?.trim())
      .map((r) => ({
        entityType: 'hadith' as const,
        entityId: idByNo.get(r.values.number)!,
        lang: 'en',
        text: stripLeadingNumber(r.h.englishText.trim()),
        translator: r.h.translator || translator,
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

    const gradeRows = [];
    for (const r of items)
      for (const g of gradingsOf(r.h)) {
        const code = gradeCode(g.gradeAr);
        gradeRows.push({
          hadithId: idByNo.get(r.values.number)!,
          graderId: await graderId(db, g.grader),
          gradeAr: g.gradeAr,
          // A bare grade gets our label; a qualified one ("صحيح ظاهراً", apparently sahih)
          // keeps the source's English so the qualification is not lost.
          gradeEn:
            code && !g.gradeAr.trim().includes(' ')
              ? GRADE_LABEL_EN[code]
              : (g.gradeEn ?? (code ? GRADE_LABEL_EN[code] : null)),
          gradeCode: code,
          reference: g.reference ?? null,
        });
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

    const ids = [...idByNo.values()];
    await db.delete(schema.isnadLinks).where(inArray(schema.isnadLinks.hadithId, ids));
    const links = items.flatMap((r) =>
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
  await db
    .update(schema.books)
    .set({ contentVersion: sql`${schema.books.contentVersion} + 1` })
    .where(eq(schema.books.id, bookId));
}

export interface ThaqalaynNetOptions extends FetchOptions {
  /** Our book slug, e.g. "tahdhib-al-ahkam". */
  book?: string;
  volume?: number;
  quiet?: boolean;
}

export async function importThaqalaynNet(db: Db, opts: ThaqalaynNetOptions = {}) {
  return runJob(
    db,
    {
      sourceKey: FETCH_SOURCE,
      kind: 'thaqalayn-net',
      params: { ...opts, fetchImpl: undefined },
      quiet: opts.quiet,
    },
    async (ctx) => {
      const content = await sourceByKey(db, CONTENT_SOURCE);
      const books = THAQALAYN_NET_BOOKS.filter((b) => !opts.book || b.slug === opts.book);
      if (!books.length) throw new Error(`No thaqalayn.net book "${opts.book}"`);
      const sums: string[] = [];
      for (const book of books)
        for (const vol of book.volumes) {
          if (opts.volume && vol.volume !== opts.volume) continue;
          const { rows, sha256 } = await fetchTqNetVolume(vol.apiId, opts);
          sums.push(sha256);
          ctx.log(`importing ${vol.apiId} (${rows.length} rows)`);
          await importTqNetVolume(ctx, book, vol, rows, content.id);
          bump(ctx.stats, 'volumes');
        }
      ctx.log(`done: ${JSON.stringify(ctx.stats)}`);
      return { checksum: combinedChecksum(sums) };
    },
  );
}
