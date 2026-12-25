import { sql, type Db, type SQL } from '@hl/db';
import { formatCitation, type Locale } from '@hl/shared';
import { one, rows } from '../lib/db.js';
import { notPlaceholder, translationsFor } from '../lib/translations.js';
import type { z } from 'zod';
import type { ChapterInfo, SectionInfo } from '../schemas/library.js';
import type { Grading } from '../schemas/common.js';
import { visibleBook } from '../lib/visibility.js';

export interface ServiceConfig {
  webUrl: string;
  filesUrl: string | null;
  env?: Record<string, string | undefined>;
}

const titles = (r: Record<string, unknown>, p = '') => ({
  ar: (r[`${p}title_ar`] as string | null) ?? null,
  en: (r[`${p}title_en`] as string | null) ?? null,
  ur: (r[`${p}title_ur`] as string | null) ?? null,
});

/** Title in the requested locale, falling back to English, then Arabic. */
const pick = (t: { ar: string | null; en: string | null; ur: string | null }, locale: Locale) =>
  t[locale] ?? t.en ?? t.ar ?? '';

// ---------------------------------------------------------------- books

interface BookRow {
  id: number;
  slug: string;
  title_ar: string | null;
  title_en: string | null;
  title_ur: string | null;
  category: string;
  kind: 'structured' | 'text' | 'pdf';
  century_ah: number | null;
  cover_r2_key: string | null;
  content_version: number;
  description_md: string | null;
  license: string | null;
  author_id: number | null;
  author_ar: string | null;
  author_en: string | null;
  author_ur: string | null;
  death_year_ah: number | null;
  source_key: string;
  source_name: string;
  source_url: string | null;
  source_license: string | null;
  attribution_text: string | null;
  terms_url: string | null;
  volume_count: number;
}

const bookSelect = sql`
  select b.id, b.slug, b.title_ar, b.title_en, b.title_ur, b.category, b.kind, b.century_ah, b.cover_r2_key,
         b.content_version, b.description_md, b.license,
         a.id as author_id, a.name_ar as author_ar, a.name_en as author_en, a.name_ur as author_ur, a.death_year_ah,
         s.key as source_key, s.name as source_name, s.url as source_url, s.license as source_license,
         s.attribution_text, s.terms_url,
         (select count(*)::int from volumes v where v.book_id = b.id) as volume_count
  from books b join sources s on s.id = b.source_id left join authors a on a.id = b.author_id`;

export function sourceCredit(
  r: Pick<
    BookRow,
    | 'source_key'
    | 'source_name'
    | 'source_url'
    | 'source_license'
    | 'attribution_text'
    | 'terms_url'
  >,
) {
  return {
    key: r.source_key,
    name: r.source_name,
    url: r.source_url,
    license: r.source_license,
    attribution: r.attribution_text,
    termsUrl: r.terms_url,
  };
}

function toSummary(r: BookRow) {
  return {
    id: Number(r.id),
    slug: r.slug,
    title: titles(r as unknown as Record<string, unknown>),
    author: r.author_id
      ? {
          id: Number(r.author_id),
          name: { ar: r.author_ar, en: r.author_en, ur: r.author_ur },
          deathYearAh: r.death_year_ah,
        }
      : null,
    category: r.category as never,
    kind: r.kind,
    centuryAh: r.century_ah,
    // Served by the API (and so from the web's own origin, which its CSP allows for images).
    coverUrl: r.cover_r2_key ? `/v1/${r.cover_r2_key}` : null,
    volumeCount: r.volume_count,
    contentVersion: r.content_version,
    source: sourceCredit(r),
  };
}

export interface BookFilters {
  category?: string;
  kind?: string;
  author?: number;
  century?: number;
  lang?: string;
  hasAudio?: boolean;
  reviewed?: boolean;
  q?: string;
  limit: number;
  offset: number;
}

/** Hadith of a book (alias h), for EXISTS filters. */
const bookHadith = (cond: SQL) => sql`exists (
  select 1 from volumes v join sections se on se.volume_id = v.id join chapters c on c.section_id = se.id
  join hadith h on h.chapter_id = c.id where v.book_id = b.id and ${cond})`;

export async function listBooks(db: Db, f: BookFilters, cfg: ServiceConfig) {
  const where: SQL[] = [visibleBook(cfg.env)];
  if (f.category) where.push(sql`b.category = ${f.category}`);
  if (f.kind) where.push(sql`b.kind = ${f.kind}`);
  if (f.author) where.push(sql`b.author_id = ${f.author}`);
  if (f.century) where.push(sql`b.century_ah = ${f.century}`);
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    where.push(
      sql`(b.title_en ilike ${like} or b.title_ar ilike ${like} or b.title_ur ilike ${like} or b.slug ilike ${like})`,
    );
  }
  if (f.lang && f.lang !== 'ar')
    where.push(
      bookHadith(
        sql`exists (select 1 from translations t where t.entity_type = 'hadith' and t.entity_id = h.id and t.lang = ${f.lang} and t.review_status <> 'rejected' and ${notPlaceholder})`,
      ),
    );
  if (f.hasAudio !== undefined) {
    const cond = bookHadith(
      sql`exists (select 1 from audio_tracks at where at.entity_type = 'hadith' and at.entity_id = h.id)`,
    );
    where.push(f.hasAudio ? cond : sql`not ${cond}`);
  }
  if (f.reviewed !== undefined) {
    const pending = bookHadith(
      sql`exists (select 1 from translations t where t.entity_type = 'hadith' and t.entity_id = h.id and t.review_status = 'pending')`,
    );
    where.push(f.reviewed ? sql`not ${pending}` : pending);
  }
  const cond = sql.join(where, sql` and `);
  const [items, total] = await Promise.all([
    rows<BookRow>(
      db,
      sql`${bookSelect} where ${cond} order by b.kind = 'structured' desc, b.title_en nulls last, b.slug limit ${f.limit} offset ${f.offset}`,
    ),
    one<{ n: number }>(
      db,
      sql`select count(*)::int as n from books b join sources s on s.id = b.source_id where ${cond}`,
    ),
  ]);
  return {
    items: items.map((r) => toSummary(r)),
    total: total?.n ?? 0,
    limit: f.limit,
    offset: f.offset,
  };
}

async function visibleBookBy(db: Db, cond: SQL, cfg: ServiceConfig) {
  return one<BookRow>(db, sql`${bookSelect} where ${cond} and ${visibleBook(cfg.env)}`);
}

export async function getBook(db: Db, slug: string, cfg: ServiceConfig) {
  const b = await visibleBookBy(db, sql`b.slug = ${slug}`, cfg);
  if (!b) return null;
  const [structure, pages, translators, pdfs] = await Promise.all([
    rows<Record<string, unknown>>(
      db,
      sql`select v.id, v.number, v.title_ar, v.title_en,
                 se.id as sid, se.number as snum, se.title_ar as s_title_ar, se.title_en as s_title_en, se.title_ur as s_title_ur,
                 (select count(*)::int from chapters c where c.section_id = se.id) as chapter_count,
                 (select count(*)::int from hadith h join chapters c on c.id = h.chapter_id where c.section_id = se.id) as hadith_count
          from volumes v left join sections se on se.volume_id = v.id
          where v.book_id = ${b.id} order by v.number, se.number`,
    ),
    rows<{ volume_id: number; n: number }>(
      db,
      sql`select volume_id, count(*)::int as n from book_pages where book_id = ${b.id} group by 1`,
    ),
    rows<{ lang: string; translator: string; origin: string; n: number }>(
      db,
      sql`select t.lang, t.translator, t.origin::text, count(*)::int as n
          from translations t join hadith h on t.entity_type = 'hadith' and t.entity_id = h.id
          join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
          where v.book_id = ${b.id} and t.review_status <> 'rejected' and ${notPlaceholder} group by 1, 2, 3 order by 1, 4 desc`,
    ),
    rows<{
      id: number;
      volume: number | null;
      pages: number | null;
      language: string | null;
      edition: string | null;
      ocr: number;
      unreviewed: number;
    }>(
      db,
      sql`select f.id, v.number as volume, f.pages, f.language, f.edition,
                 count(p.id) filter (where p.ocr_engine <> 'text-layer')::int as ocr,
                 count(p.id) filter (where p.ocr_engine <> 'text-layer' and p.review_status <> 'approved')::int as unreviewed
          from pdf_files f left join volumes v on v.id = f.volume_id left join pdf_pages p on p.pdf_id = f.id
          where f.book_id = ${b.id} and f.ingest_status in ('indexed', 'review')
          group by f.id, v.number order by v.number nulls first, f.id`,
    ),
  ]);
  const pageCount = new Map(pages.map((p) => [Number(p.volume_id), p.n]));
  const volumes = new Map<
    number,
    {
      id: number;
      number: number;
      title: ReturnType<typeof titles>;
      sections: z.infer<typeof SectionInfo>[];
      pageCount: number;
    }
  >();
  for (const r of structure) {
    const id = Number(r.id);
    if (!volumes.has(id))
      volumes.set(id, {
        id,
        number: r.number as number,
        title: { ...titles(r), ur: null },
        sections: [],
        pageCount: pageCount.get(id) ?? 0,
      });
    if (r.sid != null)
      volumes.get(id)!.sections.push({
        id: Number(r.sid),
        number: r.snum as number,
        title: titles(r, 's_'),
        chapterCount: r.chapter_count as number,
        hadithCount: r.hadith_count as number,
      });
  }
  return {
    ...toSummary(b),
    description: b.description_md,
    license: b.license ?? b.source_license,
    translators: translators.map((t) => ({
      lang: t.lang,
      translator: t.translator,
      origin: t.origin,
      count: t.n,
    })),
    volumes: [...volumes.values()],
    pdfs: pdfs.map((f) => ({
      id: Number(f.id),
      volume: f.volume,
      pages: f.pages ?? 0,
      language: f.language,
      edition: f.edition,
      text: (f.ocr === 0
        ? 'text-layer'
        : f.unreviewed === 0
          ? 'ocr-reviewed'
          : 'ocr-unreviewed') as 'text-layer' | 'ocr-reviewed' | 'ocr-unreviewed',
    })),
  };
}

// ---------------------------------------------------------------- volumes & chapters

interface CtxRow {
  book_id: number;
  slug: string;
  b_title_ar: string | null;
  b_title_en: string | null;
  b_title_ur: string | null;
  kind: 'structured' | 'text' | 'pdf';
  volume_id: number;
  volume_number: number;
}
const bookContext = (r: CtxRow) => ({
  id: Number(r.book_id),
  slug: r.slug,
  title: { ar: r.b_title_ar, en: r.b_title_en, ur: r.b_title_ur },
  kind: r.kind,
});

export async function getVolume(db: Db, id: number, cfg: ServiceConfig) {
  const v = await one<CtxRow & { title_ar: string | null; title_en: string | null }>(
    db,
    sql`select v.id as volume_id, v.number as volume_number, v.title_ar, v.title_en,
               b.id as book_id, b.slug, b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur, b.kind
        from volumes v join books b on b.id = v.book_id join sources s on s.id = b.source_id
        where v.id = ${id} and ${visibleBook(cfg.env)}`,
  );
  if (!v) return null;
  const chs = await rows<Record<string, unknown>>(
    db,
    sql`select se.id as sid, se.number as snum, se.title_ar as s_title_ar, se.title_en as s_title_en, se.title_ur as s_title_ur,
               c.id, c.number, c.title_ar, c.title_en, c.title_ur,
               (select count(*)::int from hadith h where h.chapter_id = c.id) as hadith_count,
               coalesce((c.external_ids->>'startPage')::int, (select min(p.page_no) from book_pages p where p.chapter_id = c.id)) as first_page
        from sections se left join chapters c on c.section_id = se.id
        where se.volume_id = ${id} order by se.number, c.number`,
  );
  const pc = await one<{ n: number }>(
    db,
    sql`select count(*)::int as n from book_pages where volume_id = ${id}`,
  );
  const sections = new Map<
    number,
    {
      id: number;
      number: number;
      title: ReturnType<typeof titles>;
      chapters: z.infer<typeof ChapterInfo>[];
    }
  >();
  for (const r of chs) {
    const sid = Number(r.sid);
    if (!sections.has(sid))
      sections.set(sid, {
        id: sid,
        number: r.snum as number,
        title: titles(r, 's_'),
        chapters: [],
      });
    if (r.id != null)
      sections.get(sid)!.chapters.push({
        id: Number(r.id),
        number: r.number as number,
        title: titles(r),
        hadithCount: r.hadith_count as number,
        firstPage: (r.first_page as number | null) ?? null,
      });
  }
  return {
    id: Number(v.volume_id),
    number: v.volume_number,
    title: { ar: v.title_ar, en: v.title_en, ur: null },
    book: bookContext(v),
    sections: [...sections.values()],
    pageCount: pc?.n ?? 0,
  };
}

export async function gradingsFor(db: Db, ids: number[]) {
  const out = new Map<number, z.infer<typeof Grading>[]>();
  if (!ids.length) return out;
  const result = await rows<Record<string, unknown>>(
    db,
    sql`select g.hadith_id, gr.name_en as grader, gr.work_title as work, g.grade_ar, g.grade_en, g.grade_code, g.reference
        from gradings g join graders gr on gr.id = g.grader_id where g.hadith_id in ${ids} order by g.hadith_id, gr.name_en`,
  );
  for (const r of result) {
    const id = Number(r.hadith_id);
    if (!out.has(id)) out.set(id, []);
    out.get(id)!.push({
      grader: r.grader as string,
      work: (r.work as string | null) ?? null,
      gradeAr: (r.grade_ar as string | null) ?? null,
      gradeEn: (r.grade_en as string | null) ?? null,
      gradeCode: (r.grade_code as z.infer<typeof Grading>['gradeCode']) ?? null,
      reference: (r.reference as string | null) ?? null,
    });
  }
  return out;
}

interface HadithRow {
  id: number;
  number: number;
  number_in_book: number | null;
  isnad_ar: string | null;
  matn_ar: string | null;
  text_ar_full: string;
}

async function hadithBriefs(db: Db, list: HadithRow[], langs: string[] | null) {
  const ids = list.map((h) => Number(h.id));
  const [tr, gr] = await Promise.all([
    translationsFor(db, 'hadith', ids, langs),
    gradingsFor(db, ids),
  ]);
  return list.map((h) => ({
    id: Number(h.id),
    number: h.number,
    numberInBook: h.number_in_book,
    isnadAr: h.isnad_ar,
    matnAr: h.matn_ar,
    textAr: h.text_ar_full,
    translations: tr.get(Number(h.id)) ?? [],
    gradings: gr.get(Number(h.id)) ?? [],
  }));
}

/** Ordering of chapters inside a book: (volume, section, chapter). */
const chapterOrder = sql`v.number, se.number, c.number`;

/** Chapter id from its reading path: /book/{slug}/{volume}/{section}/{chapter}. */
export async function chapterIdByPath(
  db: Db,
  slug: string,
  volume: number,
  section: number,
  chapter: number,
  cfg: ServiceConfig,
) {
  const r = await one<{ id: number }>(
    db,
    sql`select c.id from chapters c join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
        join books b on b.id = v.book_id join sources s on s.id = b.source_id
        where b.slug = ${slug} and v.number = ${volume} and se.number = ${section} and c.number = ${chapter} and ${visibleBook(cfg.env)}`,
  );
  return r ? Number(r.id) : null;
}

export async function getChapter(db: Db, id: number, langs: string[] | null, cfg: ServiceConfig) {
  const c = await one<CtxRow & Record<string, unknown>>(
    db,
    sql`select c.id, c.number, c.title_ar, c.title_en, c.title_ur,
               se.id as sid, se.number as snum, se.title_ar as s_title_ar, se.title_en as s_title_en, se.title_ur as s_title_ur,
               v.id as volume_id, v.number as volume_number,
               b.id as book_id, b.slug, b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur, b.kind
        from chapters c join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
        join books b on b.id = v.book_id join sources s on s.id = b.source_id
        where c.id = ${id} and ${visibleBook(cfg.env)}`,
  );
  if (!c) return null;
  const key = sql`(${c.volume_number}::int, ${c.snum as number}::int, ${c.number as number}::int)`;
  const neighbour = (dir: 'prev' | 'next') =>
    one<Record<string, unknown>>(
      db,
      sql`select c.id, c.title_ar, c.title_en, c.title_ur, v.number as vnum, se.number as snum, c.number as cnum
          from chapters c join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
          where v.book_id = ${c.book_id} and (v.number, se.number, c.number) ${dir === 'next' ? sql`>` : sql`<`} ${key}
          order by ${dir === 'next' ? chapterOrder : sql`v.number desc, se.number desc, c.number desc`} limit 1`,
    );
  const [prev, next, list, pages] = await Promise.all([
    neighbour('prev'),
    neighbour('next'),
    rows<HadithRow>(
      db,
      sql`select id, number, number_in_book, isnad_ar, matn_ar, text_ar_full from hadith where chapter_id = ${id} order by number`,
    ),
    one<{ first: number | null; last: number | null }>(
      db,
      sql`select coalesce((select (external_ids->>'startPage')::int from chapters where id = ${id}), min(page_no)) as first,
                 greatest(max(page_no), (select (external_ids->>'startPage')::int from chapters where id = ${id})) as last
          from book_pages where chapter_id = ${id}`,
    ),
  ]);
  const nav = (r?: Record<string, unknown>) =>
    r
      ? {
          id: Number(r.id),
          title: titles(r),
          path: { volume: r.vnum as number, section: r.snum as number, chapter: r.cnum as number },
        }
      : null;
  return {
    id: Number(c.id),
    number: c.number as number,
    title: titles(c),
    book: bookContext(c),
    volume: { id: Number(c.volume_id), number: c.volume_number },
    section: { id: Number(c.sid), number: c.snum as number, title: titles(c, 's_') },
    prev: nav(prev),
    next: nav(next),
    hadith: await hadithBriefs(db, list, langs),
    pages: pages?.first != null ? { first: pages.first, last: pages.last! } : null,
  };
}

// ---------------------------------------------------------------- hadith

export async function getHadith(
  db: Db,
  id: number,
  langs: string[] | null,
  locale: Locale,
  cfg: ServiceConfig,
) {
  const h = await one<HadithRow & CtxRow & Record<string, unknown>>(
    db,
    sql`select h.id, h.number, h.number_in_book, h.isnad_ar, h.matn_ar, h.text_ar_full, h.footnotes, h.quran_refs, h.source_ref,
               c.id as cid, c.number as cnum, c.title_ar as c_title_ar, c.title_en as c_title_en, c.title_ur as c_title_ur,
               se.id as sid, se.number as snum, se.title_ar as s_title_ar, se.title_en as s_title_en, se.title_ur as s_title_ur,
               v.id as volume_id, v.number as volume_number,
               b.id as book_id, b.slug, b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur, b.kind,
               s.key as source_key, s.name as source_name, s.url as source_url, s.license as source_license,
               s.attribution_text, s.terms_url,
               (select count(*)::int from hadith x where x.chapter_id = c.id) as chapter_count,
               (select count(*)::int from hadith x where x.chapter_id = c.id and x.number <= h.number) as chapter_pos
        from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
        join volumes v on v.id = se.volume_id join books b on b.id = v.book_id join sources s on s.id = b.source_id
        where h.id = ${id} and ${visibleBook(cfg.env)}`,
  );
  if (!h) return null;
  const chapterKey = sql`(${h.volume_number}::int, ${h.snum as number}::int, ${h.cnum as number}::int)`;
  // Neighbours: same chapter first (indexed), else the first/last hadith of the nearest non-empty chapter.
  const step = (dir: 'prev' | 'next') =>
    one<{ id: number }>(
      db,
      sql`select coalesce(
            (select id from hadith where chapter_id = ${h.cid as number} and number ${dir === 'next' ? sql`>` : sql`<`} ${h.number}
              order by number ${dir === 'next' ? sql`asc` : sql`desc`} limit 1),
            (select x.id from chapters c join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
              join lateral (select id from hadith where chapter_id = c.id order by number ${dir === 'next' ? sql`asc` : sql`desc`} limit 1) x on true
              where v.book_id = ${h.book_id} and (v.number, se.number, c.number) ${dir === 'next' ? sql`>` : sql`<`} ${chapterKey}
              order by ${dir === 'next' ? chapterOrder : sql`v.number desc, se.number desc, c.number desc`} limit 1)
          ) as id`,
    );
  const relatedQ = rows<{ id: number; number: number; matn: string }>(
    db,
    sql`select id, number, left(coalesce(matn_ar, text_ar_full), 220) as matn from hadith
        where chapter_id = ${h.cid as number} and id <> ${id} order by abs(number - ${h.number}), number limit 3`,
  );
  const [brief, chain, prev, next, related] = await Promise.all([
    hadithBriefs(db, [h], langs),
    rows<Record<string, unknown>>(
      db,
      sql`select l.position, l.raw_name_ar, n.id as nid, n.name_ar, n.name_en
          from isnad_links l left join narrators n on n.id = l.narrator_id where l.hadith_id = ${id} order by l.position`,
    ),
    step('prev'),
    step('next'),
    relatedQ,
  ]);
  const bookTitle = { ar: h.b_title_ar, en: h.b_title_en, ur: h.b_title_ur };
  const chapterTitle = titles(h, 'c_');
  const sectionTitle = titles(h, 's_');
  const url = `${cfg.webUrl}/${locale}/hadith/${id}`;
  const cite = {
    book: pick(bookTitle, locale),
    bookSlug: h.slug,
    volume: h.volume_number,
    section: pick(sectionTitle, locale) || undefined,
    // Thaqalayn often repeats the section title as the only chapter's title.
    chapter:
      pick(chapterTitle, locale) && pick(chapterTitle, locale) !== pick(sectionTitle, locale)
        ? pick(chapterTitle, locale)
        : undefined,
    hadithNo: h.number,
    url,
  };
  const sourceRef = (h.source_ref ?? {}) as { url?: string; isnadSplit?: string };
  return {
    ...brief[0]!,
    book: bookContext(h),
    volume: { id: Number(h.volume_id), number: h.volume_number },
    section: { id: Number(h.sid), number: h.snum as number, title: sectionTitle },
    chapter: { id: Number(h.cid), number: h.cnum as number, title: chapterTitle },
    inChapter: { position: Number(h.chapter_pos), count: Number(h.chapter_count) },
    chain: chain.map((l) => ({
      position: l.position as number,
      rawNameAr: l.raw_name_ar as string,
      narrator:
        l.nid != null
          ? {
              id: Number(l.nid),
              nameAr: l.name_ar as string,
              nameEn: (l.name_en as string | null) ?? null,
            }
          : null,
    })),
    chainSplit: (sourceRef.isnadSplit === 'heuristic'
      ? 'heuristic'
      : h.isnad_ar
        ? 'source'
        : 'none') as 'heuristic' | 'none' | 'source',
    footnotes: (h.footnotes as never[]) ?? [],
    quranRefs: (h.quran_refs as string[]) ?? [],
    sourceUrl: sourceRef.url ?? null,
    source: sourceCredit(h as unknown as BookRow),
    citation: { ...cite, text: formatCitation(cite, locale) },
    prev: prev?.id != null ? Number(prev.id) : null,
    next: next?.id != null ? Number(next.id) : null,
    related: related.map((r) => ({ id: Number(r.id), number: r.number, excerptAr: r.matn })),
  };
}

export async function getNarrator(db: Db, id: number) {
  const n = await one<Record<string, unknown>>(
    db,
    sql`select n.*, (select count(distinct l.hadith_id)::int from isnad_links l where l.narrator_id = n.id) as hadith_count
        from narrators n where n.id = ${id}`,
  );
  if (!n) return null;
  const ops = await rows<{ scholar: string; verdict: string; source_ref: string | null }>(
    db,
    sql`select scholar, verdict, source_ref from narrator_opinions where narrator_id = ${id} order by id`,
  );
  return {
    id: Number(n.id),
    nameAr: n.name_ar as string,
    nameEn: (n.name_en as string | null) ?? null,
    kunya: (n.kunya as string | null) ?? null,
    laqab: (n.laqab as string | null) ?? null,
    deathYearAh: (n.death_year_ah as number | null) ?? null,
    tabaqa: (n.tabaqa as number | null) ?? null,
    bio: (n.bio_md as string | null) ?? null,
    opinions: ops.map((o) => ({ scholar: o.scholar, verdict: o.verdict, sourceRef: o.source_ref })),
    hadithCount: n.hadith_count as number,
  };
}

// ---------------------------------------------------------------- text book pages

export async function getBookPage(
  db: Db,
  slug: string,
  volume: number,
  pageNo: number,
  locale: Locale,
  cfg: ServiceConfig,
) {
  const p = await one<CtxRow & BookRow & Record<string, unknown>>(
    db,
    sql`select p.id as page_id, p.page_no, p.text_ar, c.id as cid, c.title_ar as c_title_ar, c.title_en as c_title_en, c.title_ur as c_title_ur,
               v.id as volume_id, v.number as volume_number,
               b.id as book_id, b.slug, b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur, b.kind,
               s.key as source_key, s.name as source_name, s.url as source_url, s.license as source_license, s.attribution_text, s.terms_url,
               (select count(*)::int from book_pages x where x.volume_id = v.id) as page_count,
               (select max(page_no) from book_pages x where x.volume_id = v.id and x.page_no < p.page_no) as prev,
               (select min(page_no) from book_pages x where x.volume_id = v.id and x.page_no > p.page_no) as next
        from books b join sources s on s.id = b.source_id join volumes v on v.book_id = b.id
        join book_pages p on p.volume_id = v.id and p.book_id = b.id
        left join chapters c on c.id = p.chapter_id
        where b.slug = ${slug} and v.number = ${volume} and p.page_no = ${pageNo} and ${visibleBook(cfg.env)}`,
  );
  if (!p) return null;
  const bookTitle = { ar: p.b_title_ar, en: p.b_title_en, ur: p.b_title_ur };
  const chapterTitle = titles(p, 'c_');
  const url = `${cfg.webUrl}/${locale}/book/${slug}/${volume}/page/${pageNo}`;
  const cite = {
    book: pick(bookTitle, locale),
    bookSlug: slug,
    volume,
    chapter: p.cid != null ? pick(chapterTitle, locale) || undefined : undefined,
    page: pageNo,
    url,
  };
  return {
    id: Number(p.page_id),
    book: bookContext(p),
    volume: { id: Number(p.volume_id), number: p.volume_number },
    pageNo,
    pageCount: p.page_count as number,
    textAr: p.text_ar as string,
    chapter: p.cid != null ? { id: Number(p.cid), title: chapterTitle } : null,
    prev: (p.prev as number | null) ?? null,
    next: (p.next as number | null) ?? null,
    source: sourceCredit(p),
    citation: { ...cite, text: formatCitation(cite, locale) },
  };
}

// ---------------------------------------------------------------- sources, home, offline

export async function listSources(db: Db, cfg: ServiceConfig) {
  const result = await rows<Record<string, unknown>>(
    db,
    sql`select s.*, (select count(*)::int from books b where b.source_id = s.id and ${visibleBook(cfg.env)}) as published_books
        from sources s where s.key <> 'dev-fixture' or ${cfg.env?.NODE_ENV !== 'production'} order by s.name`,
  );
  return result.map((s) => ({
    key: s.key as string,
    name: s.name as string,
    url: (s.url as string | null) ?? null,
    license: (s.license as string | null) ?? null,
    attribution: (s.attribution_text as string | null) ?? null,
    termsUrl: (s.terms_url as string | null) ?? null,
    permissionStatus: s.permission_status as 'cleared' | 'pending' | 'denied',
    commercialOk: s.commercial_ok as boolean,
    publishedBooks: s.published_books as number,
    importedAt: s.imported_at ? new Date(s.imported_at as string).toISOString() : null,
  }));
}

/** Curated order for the home shelf; missing books are skipped. */
export const FEATURED = [
  'al-kafi',
  'nahj-al-balagha',
  'al-khisal',
  'uyun-akhbar-al-rida',
  'kamil-al-ziyarat',
  'al-tawhid',
  'tuhaf-al-uqul',
];

const dailyCache = new Map<string, number | null>();

/**
 * Deterministic "hadith of the day": among short hadith that have an English translation and a
 * grading coded sahih, the one whose md5(id || date) sorts first. Same answer all day, everywhere.
 */
export async function hadithOfTheDayId(db: Db, date: string, cfg: ServiceConfig) {
  if (dailyCache.has(date)) return dailyCache.get(date)!;
  const r = await one<{ id: number }>(
    db,
    sql`select h.id from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
        join volumes v on v.id = se.volume_id join books b on b.id = v.book_id join sources s on s.id = b.source_id
        where ${visibleBook(cfg.env)} and length(h.text_ar_full) < 500 and h.isnad_ar is not null
          and exists (select 1 from translations t where t.entity_type = 'hadith' and t.entity_id = h.id and t.lang = 'en' and t.review_status = 'approved')
          and exists (select 1 from gradings g where g.hadith_id = h.id and g.grade_code = 'sahih')
        order by md5(h.id::text || ${date}) limit 1`,
  );
  const id = r ? Number(r.id) : null;
  if (dailyCache.size > 30) dailyCache.clear();
  dailyCache.set(date, id);
  return id;
}

export async function featuredBooks(db: Db, cfg: ServiceConfig) {
  const list = await rows<BookRow>(
    db,
    sql`${bookSelect} where b.slug in ${FEATURED} and ${visibleBook(cfg.env)}`,
  );
  return list
    .sort((a, b) => FEATURED.indexOf(a.slug) - FEATURED.indexOf(b.slug))
    .map((r) => toSummary(r));
}

export async function bookVersion(db: Db, slug: string, cfg: ServiceConfig) {
  const r = await one<{ v: number }>(
    db,
    sql`select b.content_version as v from books b join sources s on s.id = b.source_id where b.slug = ${slug} and ${visibleBook(cfg.env)}`,
  );
  return r ? r.v : null;
}

/** Versioned offline pack for one book (optionally one volume). */
export async function offlinePack(
  db: Db,
  slug: string,
  volume: number | undefined,
  cfg: ServiceConfig,
) {
  const book = await getBook(db, slug, cfg);
  if (!book) return null;
  const vols = book.volumes.filter((v) => volume === undefined || v.number === volume);
  if (!vols.length) return undefined;
  const volIds = vols.map((v) => v.id);
  const chapters = await rows<Record<string, unknown>>(
    db,
    sql`select c.id, c.number, c.title_ar, c.title_en, c.title_ur, se.id as sid, v.number as vnum
        from chapters c join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
        where v.id in ${volIds} order by ${chapterOrder}`,
  );
  const hadith = await rows<HadithRow & { chapter_id: number }>(
    db,
    sql`select h.id, h.chapter_id, h.number, h.number_in_book, h.isnad_ar, h.matn_ar, h.text_ar_full
        from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
        where se.volume_id in ${volIds} order by h.chapter_id, h.number`,
  );
  const briefs = new Map<number, unknown[]>();
  for (let i = 0; i < hadith.length; i += 2000) {
    const slice = hadith.slice(i, i + 2000);
    const b = await hadithBriefs(db, slice, null);
    slice.forEach((h, j) => {
      const cid = Number(h.chapter_id);
      if (!briefs.has(cid)) briefs.set(cid, []);
      briefs.get(cid)!.push(b[j]);
    });
  }
  const pages = await rows<{
    volume_id: number;
    page_no: number;
    chapter_id: number | null;
    text_ar: string;
  }>(
    db,
    sql`select volume_id, page_no, chapter_id, text_ar from book_pages where volume_id in ${volIds} order by volume_id, page_no`,
  );
  const volNo = new Map(vols.map((v) => [v.id, v.number]));
  return {
    format: 1,
    slug,
    version: book.contentVersion,
    volume: volume ?? null,
    generatedAt: new Date().toISOString(),
    book: { ...book, volumes: vols },
    chapters: chapters.map((c) => ({
      id: Number(c.id),
      sectionId: Number(c.sid),
      volume: c.vnum as number,
      number: c.number as number,
      title: titles(c),
      hadith: briefs.get(Number(c.id)) ?? [],
    })),
    pages: pages.map((p) => ({
      volume: volNo.get(Number(p.volume_id))!,
      pageNo: p.page_no,
      chapterId: p.chapter_id != null ? Number(p.chapter_id) : null,
      textAr: p.text_ar,
    })),
  };
}

export async function offlineManifest(db: Db, cfg: ServiceConfig) {
  const list = await rows<{
    slug: string;
    content_version: number;
    kind: string;
    volumes: number;
    updated_at: string;
  }>(
    db,
    sql`select b.slug, b.content_version, b.kind, b.updated_at,
               (select count(*)::int from volumes v where v.book_id = b.id) as volumes
        from books b join sources s on s.id = b.source_id where ${visibleBook(cfg.env)} order by b.slug`,
  );
  return list.map((b) => ({
    slug: b.slug,
    version: b.content_version,
    kind: b.kind as 'structured' | 'text' | 'pdf',
    volumes: b.volumes,
    updatedAt: new Date(b.updated_at).toISOString(),
  }));
}
