import type { Meilisearch, MultiSearchQuery } from 'meilisearch';
import { sql, visibleBook, type Db } from '@hl/db';
import { hasArabicScript, normalizeArabic, normalizeQuery } from '@hl/shared';
import { indexName, SCOPES, type Scope } from './indexes.js';

/** Highlight markers (Unicode private use), so clients can render matches without parsing HTML. */
export const MARK_START = '\uE000';
export const MARK_END = '\uE001';

export interface SearchParams {
  q: string;
  scopes?: Scope[];
  book?: string;
  author?: number;
  grade?: string;
  lang?: 'ar' | 'en' | 'ur';
  /** Match the words together, in order. */
  phrase?: boolean;
  /** Results per scope. */
  limit?: number;
  /** Only with a single scope (paging through one group). */
  offset?: number;
  prefix?: string;
  env?: Record<string, string | undefined>;
}

export interface Target {
  book?: string;
  volume?: number;
  section?: number;
  chapter?: number;
  page?: number;
  /** PDF id: the page is a PDF page (open /pdf/{pdf}?page={page}). */
  pdf?: number;
  hadith?: number;
  surah?: number;
  ayah?: number;
  dua?: string;
  narrator?: number;
  /** Dictionary word (open /dictionary/{word}). */
  word?: string;
}

export interface SearchHit {
  id: string;
  scope: Scope;
  kind: string;
  title: { ar: string | null; en: string | null; ur: string | null };
  /** Matching excerpts with MARK_START/MARK_END around matches. */
  snippets: { lang: 'ar' | 'en' | 'ur'; text: string }[];
  book: { slug: string; title: { ar: string | null; en: string | null } } | null;
  grade: string[];
  number: number | null;
  target: Target;
}

export interface SearchGroup {
  scope: Scope;
  total: number;
  hits: SearchHit[];
}

export interface SearchResult {
  engine: 'meilisearch' | 'postgres';
  query: string;
  groups: SearchGroup[];
  ms: number;
}

const quote = (s: string) => JSON.stringify(s);

function filters(scope: Scope, p: SearchParams): string[] {
  const f: string[] = [];
  if (p.book && ['hadith', 'books', 'pages'].includes(scope)) f.push(`book = ${quote(p.book)}`);
  if (p.author && ['hadith', 'pages'].includes(scope)) f.push(`author = ${p.author}`);
  if (p.author && scope === 'books') f.push(`author_id = ${p.author}`);
  if (p.grade && scope === 'hadith') f.push(`grade = ${quote(p.grade)}`);
  if (p.lang && p.lang !== 'ar' && ['hadith', 'quran', 'duas'].includes(scope))
    f.push(`langs = ${quote(p.lang)}`);
  return f;
}

/** Scopes that make sense for the filters given (a book filter excludes the Quran, duas and narrators). */
function scopesFor(p: SearchParams): Scope[] {
  const s = p.scopes?.length ? p.scopes : [...SCOPES];
  if (p.book || p.author || p.grade)
    return s.filter(
      (x) => ['hadith', 'books', 'pages'].includes(x) && (!p.grade || x === 'hadith'),
    );
  return s;
}

const CROP: Record<Scope, string[]> = {
  hadith: ['ar:36', 'en:40', 'ur:40'],
  books: [],
  quran: ['ar:40', 'en:40', 'ur:40'],
  pages: ['ar:40'],
  duas: ['ar:30', 'en:30', 'ur:30'],
  narrators: [],
  dictionary: [],
};

type Raw = Record<string, unknown> & { _formatted?: Record<string, unknown> };

function toHit(scope: Scope, d: Raw): SearchHit {
  const f = (d._formatted ?? {}) as Record<string, string | null>;
  const has = (s: string | null | undefined) => !!s && s.includes(MARK_START);
  const snippets: SearchHit['snippets'] = [];
  for (const lang of ['ar', 'en', 'ur'] as const) {
    const text = f[lang];
    if (text && (has(text) || (lang === 'ar' && scope !== 'books'))) snippets.push({ lang, text });
  }
  // Show the Arabic line plus whichever translations matched; keep at most one unmatched line.
  const shown = snippets.filter((s, i) => has(s.text) || i === 0);
  const book = d.book
    ? {
        slug: d.book as string,
        title: { ar: (d.book_title_ar as string) ?? null, en: (d.book_title_en as string) ?? null },
      }
    : null;
  const base = {
    id: d.id as string,
    scope,
    book,
    grade: (d.grade as string[]) ?? [],
    number: (d.number as number) ?? null,
    snippets: shown,
  };
  switch (scope) {
    case 'hadith':
      return {
        ...base,
        kind: 'hadith',
        title: { ar: f.chapter_ar ?? null, en: f.chapter_en ?? null, ur: null },
        target: { book: d.book as string, hadith: d.hadith_id as number },
      };
    case 'books': {
      const chapter = d.kind === 'chapter';
      const target: Target = !chapter
        ? { book: d.book as string }
        : d.book_kind === 'text' && d.page
          ? { book: d.book as string, volume: d.volume as number, page: d.page as number }
          : {
              book: d.book as string,
              volume: d.volume as number,
              section: d.section as number,
              chapter: d.chapter as number,
            };
      return {
        ...base,
        kind: d.kind as string,
        title: { ar: f.title_ar ?? null, en: f.title_en ?? null, ur: f.title_ur ?? null },
        target,
      };
    }
    case 'quran':
      return {
        ...base,
        kind: 'ayah',
        title: {
          ar: (d.surah_name_ar as string) ?? null,
          en: `${d.surah_name_en ?? ''} ${d.verse_key}`.trim(),
          ur: null,
        },
        target: { surah: d.surah as number, ayah: d.ayah as number },
      };
    case 'pages':
      if (d.pdf != null)
        return {
          ...base,
          kind: 'pdf_page',
          title: { ar: null, en: null, ur: null },
          number: (d.page as number) ?? null,
          target: { book: d.book as string, pdf: d.pdf as number, page: d.page as number },
        };
      return {
        ...base,
        kind: 'page',
        title: { ar: (d.chapter_ar as string) ?? null, en: null, ur: null },
        number: (d.page as number) ?? null,
        target: { book: d.book as string, volume: d.volume as number, page: d.page as number },
      };
    case 'duas':
      return {
        ...base,
        kind: d.category as string,
        title: { ar: f.title_ar ?? null, en: f.title_en ?? null, ur: f.title_ur ?? null },
        target: { dua: d.slug as string },
      };
    case 'dictionary':
      return {
        ...base,
        kind: 'word',
        snippets: [
          ...(d.en ? [{ lang: 'en' as const, text: (f.en ?? (d.en as string)) as string }] : []),
          ...(d.ur ? [{ lang: 'ur' as const, text: (f.ur ?? (d.ur as string)) as string }] : []),
        ],
        title: { ar: f.ar ?? (d.ar as string), en: null, ur: null },
        target: { word: d.ar as string },
      };
    case 'narrators':
      return {
        ...base,
        kind: 'narrator',
        title: { ar: f.name_ar ?? null, en: f.name_en ?? null, ur: null },
        target: { narrator: d.narrator_id as number },
      };
  }
}

/** Keyword search across scopes with Meilisearch; results grouped by scope. */
export async function searchMeili(meili: Meilisearch, p: SearchParams): Promise<SearchResult> {
  const t0 = Date.now();
  const query = normalizeQuery(p.q);
  const q = p.phrase ? `"${query.replace(/"/g, '')}"` : query;
  const scopes = scopesFor(p);
  const limit = p.limit ?? 5;
  const queries: MultiSearchQuery[] = scopes.map((scope) => ({
    indexUid: indexName(scope, p.prefix),
    q,
    filter: filters(scope, p),
    limit,
    offset: scopes.length === 1 ? (p.offset ?? 0) : 0,
    attributesToHighlight: ['*'],
    attributesToCrop: CROP[scope],
    cropMarker: '…',
    highlightPreTag: MARK_START,
    highlightPostTag: MARK_END,
    showMatchesPosition: false,
    // Every word must match (ranking still favours proximity and exactness).
    matchingStrategy: 'all',
  }));
  const { results } = await meili.multiSearch({ queries });
  const groups = results.map((r, i) => ({
    scope: scopes[i]!,
    total: r.estimatedTotalHits ?? r.totalHits ?? r.hits.length,
    hits: r.hits.map((h) => toHit(scopes[i]!, h as Raw)),
  }));
  return { engine: 'meilisearch', query, groups, ms: Date.now() - t0 };
}

// ---------------------------------------------------------------- Postgres fallback

/** Marks every occurrence of `needle` in a window around the first match. */
function excerpt(text: string, needle: string, width = 120) {
  const i = text.indexOf(needle);
  if (i < 0) return text.slice(0, width * 2) + (text.length > width * 2 ? '…' : '');
  const start = Math.max(0, i - width);
  const end = Math.min(text.length, i + needle.length + width);
  const part = text.slice(start, end).split(needle).join(`${MARK_START}${needle}${MARK_END}`);
  return `${start > 0 ? '…' : ''}${part}${end < text.length ? '…' : ''}`;
}

/**
 * Fallback when Meilisearch is unavailable: substring match on the normalised columns (trigram
 * indexes) and on translations. Slower and unranked, but the site keeps answering.
 */
export async function searchPostgres(db: Db, p: SearchParams): Promise<SearchResult> {
  const t0 = Date.now();
  const query = normalizeQuery(p.q);
  const arabic = hasArabicScript(query);
  const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const limit = p.limit ?? 5;
  const vis = visibleBook(p.env);
  const scopes = scopesFor(p).filter((s) => s !== 'narrators' && s !== 'duas');
  const groups: SearchGroup[] = [];
  const exec = async (q: ReturnType<typeof sql>) =>
    (await db.execute(q)) as unknown as Record<string, unknown>[];
  const bookF = p.book ? sql`and b.slug = ${p.book}` : sql``;

  for (const scope of scopes) {
    if (scope === 'hadith') {
      const rows = await exec(
        arabic
          ? sql`select h.id, h.number, h.text_ar_norm as t, b.slug, b.title_ar, b.title_en, c.title_ar as c_ar, c.title_en as c_en, count(*) over() as total
                from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
                join books b on b.id = v.book_id join sources s on s.id = b.source_id
                where h.text_ar_norm like ${like} and ${vis} ${bookF} order by h.id limit ${limit}`
          : sql`select h.id, h.number, tr.text as t, tr.lang, b.slug, b.title_ar, b.title_en, c.title_ar as c_ar, c.title_en as c_en, count(*) over() as total
                from translations tr join hadith h on h.id = tr.entity_id join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
                join volumes v on v.id = se.volume_id join books b on b.id = v.book_id join sources s on s.id = b.source_id
                where tr.entity_type = 'hadith' and lower(tr.text) like ${like} and (tr.origin = 'published' or tr.review_status = 'approved')
                  and ${vis} ${bookF} order by h.id limit ${limit}`,
      );
      groups.push({
        scope,
        total: Number(rows[0]?.total ?? 0),
        hits: rows.map((r) => ({
          id: `h${r.id}`,
          scope,
          kind: 'hadith',
          title: { ar: (r.c_ar as string) ?? null, en: (r.c_en as string) ?? null, ur: null },
          snippets: [
            {
              lang: arabic ? 'ar' : ((r.lang as 'en') ?? 'en'),
              text: excerpt(arabic ? String(r.t) : String(r.t).toLowerCase(), query),
            },
          ],
          book: {
            slug: r.slug as string,
            title: { ar: (r.title_ar as string) ?? null, en: (r.title_en as string) ?? null },
          },
          grade: [],
          number: (r.number as number) ?? null,
          target: { book: r.slug as string, hadith: Number(r.id) },
        })),
      });
    } else if (scope === 'dictionary') {
      const wordStart = `(^|[^a-z])${query.toLowerCase().replace(/[^a-z ]/g, '')}`;
      const rows = await exec(
        arabic
          ? sql`select id, lemma, root, gloss_en, gloss_ur, count(*) over() as total from dictionary_entries
                where lexicon = 'camel' and pos <> 'noun_prop' and lemma_norm like ${like}
                order by (lemma_norm = ${query}) desc, freq desc limit ${limit}`
          : // Whole words from their start ("ilm" is not in "film"), transliterations included.
            sql`select id, lemma, root, gloss_en, gloss_ur, count(*) over() as total from dictionary_entries
                where lexicon = 'camel' and pos <> 'noun_prop'
                  and (lower(gloss_en) ~ ${wordStart} or translit ~ ${wordStart})
                order by (translit ~ ${wordStart}) desc, freq desc limit ${limit}`,
      );
      groups.push({
        scope,
        total: Number(rows[0]?.total ?? 0),
        hits: rows.map((r) => ({
          id: `d${r.id}`,
          scope,
          kind: 'word',
          title: { ar: r.lemma as string, en: null, ur: null },
          snippets: [
            ...(r.gloss_en ? [{ lang: 'en' as const, text: String(r.gloss_en) }] : []),
            ...(r.gloss_ur ? [{ lang: 'ur' as const, text: String(r.gloss_ur) }] : []),
          ],
          book: null,
          grade: [],
          number: null,
          target: { word: r.lemma as string },
        })),
      });
    } else if (scope === 'quran' && arabic) {
      const rows = await exec(
        sql`select a.id, a.ayah_no, a.verse_key, a.text_norm, s.number, s.name_ar, s.name_en, count(*) over() as total
            from ayahs a join surahs s on s.id = a.surah_id where a.text_norm like ${like} order by a.id limit ${limit}`,
      );
      groups.push({
        scope,
        total: Number(rows[0]?.total ?? 0),
        hits: rows.map((r) => ({
          id: `a${r.id}`,
          scope,
          kind: 'ayah',
          title: {
            ar: r.name_ar as string,
            en: `${r.name_en ?? ''} ${r.verse_key}`.trim(),
            ur: null,
          },
          snippets: [{ lang: 'ar' as const, text: excerpt(String(r.text_norm), query) }],
          book: null,
          grade: [],
          number: null,
          target: { surah: r.number as number, ayah: r.ayah_no as number },
        })),
      });
    } else if (scope === 'pages' && arabic) {
      // Text-book pages first, then PDF pages, in one ordered list.
      const rows = await exec(
        sql`select * , count(*) over() as total from (
              select 'p' as k, p.id, null::bigint as pdf_id, p.page_no, p.text_ar_norm as t, v.number as v_no, b.slug, b.title_ar, b.title_en
              from book_pages p join books b on b.id = p.book_id join sources s on s.id = b.source_id left join volumes v on v.id = p.volume_id
              where p.text_ar_norm like ${like} and ${vis} ${bookF}
              union all
              select 'f', p.id, p.pdf_id, p.page_no, p.ocr_text_norm, v.number, b.slug, b.title_ar, b.title_en
              from pdf_pages p join pdf_files f on f.id = p.pdf_id join books b on b.id = f.book_id join sources s on s.id = b.source_id
              left join volumes v on v.id = f.volume_id
              where p.ocr_text_norm like ${like} and ${vis} ${bookF} and f.ingest_status in ('indexed', 'review')
                and p.review_status <> 'rejected'
            ) x order by k desc, id limit ${limit}`,
      );
      groups.push({
        scope,
        total: Number(rows[0]?.total ?? 0),
        hits: rows.map((r) => ({
          id: `${r.k}${r.id}`,
          scope,
          kind: r.k === 'f' ? 'pdf_page' : 'page',
          title: { ar: null, en: null, ur: null },
          snippets: [{ lang: 'ar' as const, text: excerpt(String(r.t), query) }],
          book: {
            slug: r.slug as string,
            title: { ar: (r.title_ar as string) ?? null, en: (r.title_en as string) ?? null },
          },
          grade: [],
          number: r.page_no as number,
          target:
            r.k === 'f'
              ? { book: r.slug as string, pdf: Number(r.pdf_id), page: r.page_no as number }
              : {
                  book: r.slug as string,
                  volume: (r.v_no as number) ?? 1,
                  page: r.page_no as number,
                },
        })),
      });
    } else if (scope === 'books') {
      const rows = await exec(
        sql`select b.id, b.slug, b.title_ar, b.title_en, b.title_ur, count(*) over() as total from books b join sources s on s.id = b.source_id
            where (lower(coalesce(b.title_en, '')) like ${like} or b.title_ar like ${like} or lower(b.slug) like ${like}) and ${vis} ${bookF}
            order by b.id limit ${limit}`,
      );
      groups.push({
        scope,
        total: Number(rows[0]?.total ?? 0),
        hits: rows.map((r) => ({
          id: `b${r.id}`,
          scope,
          kind: 'book',
          title: {
            ar: (r.title_ar as string) ?? null,
            en: (r.title_en as string) ?? null,
            ur: (r.title_ur as string) ?? null,
          },
          snippets: [],
          book: {
            slug: r.slug as string,
            title: { ar: (r.title_ar as string) ?? null, en: (r.title_en as string) ?? null },
          },
          grade: [],
          number: null,
          target: { book: r.slug as string },
        })),
      });
    }
  }
  return { engine: 'postgres', query: normalizeArabic(query), groups, ms: Date.now() - t0 };
}

/** Meilisearch first; Postgres when it fails or is not configured. */
export async function search(
  deps: { meili?: Meilisearch | null; db: Db },
  p: SearchParams,
  onFallback?: (e: unknown) => void,
): Promise<SearchResult> {
  if (deps.meili) {
    try {
      return await searchMeili(deps.meili, p);
    } catch (e) {
      onFallback?.(e);
    }
  }
  return searchPostgres(deps.db, p);
}
