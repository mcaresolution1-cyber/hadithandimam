import { sql, visibleBook, type Db, type SQL } from '@hl/db';
import { normalizeArabic } from '@hl/shared';
import type { Scope } from './indexes.js';

/**
 * Builds search documents straight from Postgres. Only publicly visible content is indexed: the
 * same licence rule the API applies (published book, cleared source, licence present,
 * non-commercial only when allowed). Translations: published or approved only, never drafts.
 */
export type Doc = Record<string, unknown> & { id: string };
type Row = Record<string, unknown>;

const exec = async (db: Db, q: SQL) => (await db.execute(q)) as unknown as Row[];
const n = (v: unknown) => (v == null ? null : Number(v));

/** Best translation per language for one entity type, as a lateral subquery. */
const tr = (type: string, idCol: SQL, lang: 'en' | 'ur') => sql`(
  select t.text from translations t left join sources ts on ts.id = t.source_id
  where t.entity_type = ${type} and t.entity_id = ${idCol} and t.lang = ${lang}
    and (t.origin = 'published' or t.review_status = 'approved') and t.review_status <> 'rejected'
    and (t.source_id is null or ts.permission_status = 'cleared')
  order by (t.origin = 'published') desc, t.id limit 1)`;

export interface BuildOptions {
  env?: Record<string, string | undefined>;
  /** Limit to one book (incremental reindex after an import or edit). */
  book?: string;
  batch?: number;
}

/** Yields batches of documents for a scope. */
export async function* documents(
  db: Db,
  scope: Scope,
  opts: BuildOptions = {},
): AsyncGenerator<Doc[]> {
  const size = opts.batch ?? 2000;
  const vis = visibleBook(opts.env);
  const bookFilter = opts.book ? sql`and b.slug = ${opts.book}` : sql``;
  let after = 0;
  // The pages scope holds text-book pages, then PDF pages (ids from two tables).
  let pdfPhase = false;
  for (;;) {
    let rows: Row[] = [];
    let docs: Doc[] = [];
    switch (scope) {
      case 'hadith':
        rows = await exec(
          db,
          sql`select h.id, h.number, h.matn_ar, h.text_ar_full, h.text_ar_norm, b.slug, b.category, b.author_id,
                     b.title_ar as b_ar, b.title_en as b_en, v.number as v_no, se.number as s_no, c.number as c_no,
                     c.title_ar as c_ar, c.title_en as c_en,
                     ${tr('hadith', sql`h.id`, 'en')} as en, ${tr('hadith', sql`h.id`, 'ur')} as ur,
                     (select array_agg(distinct g.grade_code) from gradings g where g.hadith_id = h.id and g.grade_code is not null) as grades
              from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
              join volumes v on v.id = se.volume_id join books b on b.id = v.book_id join sources s on s.id = b.source_id
              where h.id > ${after} and ${vis} ${bookFilter} order by h.id limit ${size}`,
        );
        docs = rows.map((r) => ({
          id: `h${r.id}`,
          hadith_id: n(r.id),
          number: r.number,
          number_text: `#${r.number}`,
          order: n(r.id),
          ar: (r.matn_ar ?? r.text_ar_full) as string,
          ar_norm: r.text_ar_norm,
          en: r.en ?? null,
          ur: r.ur ?? null,
          langs: ['ar', ...(r.en ? ['en'] : []), ...(r.ur ? ['ur'] : [])],
          grade: (r.grades as string[] | null) ?? [],
          book: r.slug,
          book_title_ar: r.b_ar,
          book_title_en: r.b_en,
          category: r.category,
          author: n(r.author_id),
          volume: r.v_no,
          section: r.s_no,
          chapter: r.c_no,
          chapter_ar: r.c_ar,
          chapter_en: r.c_en,
        }));
        break;
      case 'books': {
        // Books first (ids "b…"), then chapters ("c…"), in one pass ordered by a combined key.
        rows = await exec(
          db,
          sql`select * from (
                select 'b' as k, b.id, b.id as ord, b.slug, b.kind, b.category, b.author_id, b.title_ar, b.title_en, b.title_ur,
                       b.title_ar as b_ar, b.title_en as b_en, a.name_en as author, null::int as v_no, null::int as s_no, null::int as c_no,
                       null::int as first_page
                from books b join sources s on s.id = b.source_id left join authors a on a.id = b.author_id
                where ${vis} ${bookFilter}
                union all
                select 'c', c.id, 1000000000 + c.id, b.slug, b.kind, b.category, b.author_id, c.title_ar, c.title_en, c.title_ur,
                       b.title_ar, b.title_en, a.name_en, v.number, se.number, c.number,
                       coalesce((c.external_ids->>'startPage')::int, (select min(p.page_no) from book_pages p where p.chapter_id = c.id))
                from chapters c join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
                join books b on b.id = v.book_id join sources s on s.id = b.source_id left join authors a on a.id = b.author_id
                where ${vis} ${bookFilter} and coalesce(c.title_ar, c.title_en) is not null
              ) x where ord > ${after} order by ord limit ${size}`,
        );
        docs = rows.map((r) => ({
          id: `${r.k}${r.id}`,
          kind: r.k === 'b' ? 'book' : 'chapter',
          order: n(r.ord),
          book: r.slug,
          book_kind: r.kind,
          category: r.category,
          author_id: n(r.author_id),
          author: r.author ?? null,
          title_ar: r.title_ar,
          title_en: r.title_en,
          title_ur: r.title_ur,
          title_norm: normalizeArabic(String(r.title_ar ?? '')),
          book_title_ar: r.b_ar,
          book_title_en: r.b_en,
          volume: r.v_no,
          section: r.s_no,
          chapter: r.c_no,
          page: r.first_page,
        }));
        rows = rows.map((r) => ({ ...r, id: r.ord }));
        break;
      }
      case 'quran':
        if (opts.book) return;
        rows = await exec(
          db,
          sql`select a.id, a.ayah_no, a.verse_key, a.text_uthmani, a.text_norm, s.number, s.name_ar, s.name_en,
                     ${tr('ayah', sql`a.id`, 'en')} as en, ${tr('ayah', sql`a.id`, 'ur')} as ur
              from ayahs a join surahs s on s.id = a.surah_id
              where a.id > ${after} order by a.id limit ${size}`,
        );
        docs = rows.map((r) => ({
          id: `a${r.id}`,
          order: n(r.id),
          surah: r.number,
          ayah: r.ayah_no,
          verse_key: r.verse_key,
          surah_name: `${r.name_en ?? ''} ${r.name_ar}`.trim(),
          surah_name_ar: r.name_ar,
          surah_name_en: r.name_en,
          ar: r.text_uthmani,
          ar_norm: r.text_norm,
          en: r.en ?? null,
          ur: r.ur ?? null,
          langs: ['ar', ...(r.en ? ['en'] : []), ...(r.ur ? ['ur'] : [])],
        }));
        break;
      case 'pages':
        if (pdfPhase) {
          rows = await exec(
            db,
            sql`select p.id, p.pdf_id, p.page_no, p.ocr_text, p.ocr_text_norm, p.ocr_engine, p.review_status,
                       v.number as v_no, b.slug, b.category, b.author_id, b.title_ar as b_ar, b.title_en as b_en
                from pdf_pages p join pdf_files f on f.id = p.pdf_id join books b on b.id = f.book_id
                join sources s on s.id = b.source_id left join volumes v on v.id = f.volume_id
                where p.id > ${after} and ${vis} ${bookFilter} and f.ingest_status in ('indexed', 'review')
                  and p.review_status <> 'rejected' and coalesce(p.ocr_text_norm, '') <> ''
                order by p.id limit ${size}`,
          );
          docs = rows.map((r) => ({
            id: `f${r.id}`,
            order: 1e9 + Number(r.id),
            book: r.slug,
            category: r.category,
            author: n(r.author_id),
            book_title_ar: r.b_ar,
            book_title_en: r.b_en,
            volume: r.v_no ?? 1,
            page: r.page_no,
            pdf: n(r.pdf_id),
            ocr:
              r.ocr_engine === 'text-layer'
                ? 'text'
                : r.review_status === 'approved'
                  ? 'reviewed'
                  : 'unreviewed',
            ar: r.ocr_text,
            ar_norm: r.ocr_text_norm,
          }));
          break;
        }
        rows = await exec(
          db,
          sql`select p.id, p.page_no, p.text_ar, p.text_ar_norm, v.number as v_no, b.slug, b.category, b.author_id,
                     b.title_ar as b_ar, b.title_en as b_en, c.title_ar as c_ar
              from book_pages p join books b on b.id = p.book_id join sources s on s.id = b.source_id
              left join volumes v on v.id = p.volume_id left join chapters c on c.id = p.chapter_id
              where p.id > ${after} and ${vis} ${bookFilter} order by p.id limit ${size}`,
        );
        docs = rows.map((r) => ({
          id: `p${r.id}`,
          order: n(r.id),
          book: r.slug,
          category: r.category,
          author: n(r.author_id),
          book_title_ar: r.b_ar,
          book_title_en: r.b_en,
          volume: r.v_no ?? 1,
          page: r.page_no,
          chapter_ar: r.c_ar,
          ar: String(r.text_ar ?? '').replace(/^#+\s*/gm, ''),
          ar_norm: r.text_ar_norm,
        }));
        break;
      case 'duas':
        if (opts.book) return;
        rows = await exec(
          db,
          sql`select d.id, d.slug, d.category, d.title_ar, d.title_en, d.title_ur, d.segments,
                     ${tr('dua', sql`d.id`, 'en')} as en, ${tr('dua', sql`d.id`, 'ur')} as ur
              from duas d join sources s on s.id = d.source_id
              where d.id > ${after} and s.permission_status = 'cleared' order by d.id limit ${size}`,
        );
        docs = rows.map((r) => {
          const ar = ((r.segments as { ar?: string }[]) ?? []).map((x) => x.ar ?? '').join(' ');
          return {
            id: `d${r.id}`,
            slug: r.slug,
            category: r.category,
            title_ar: r.title_ar,
            title_en: r.title_en,
            title_ur: r.title_ur,
            ar,
            ar_norm: normalizeArabic(ar),
            en: r.en ?? null,
            ur: r.ur ?? null,
            langs: ['ar', ...(r.en ? ['en'] : []), ...(r.ur ? ['ur'] : [])],
          };
        });
        break;
      case 'narrators':
        if (opts.book) return;
        rows = await exec(
          db,
          sql`select * from narrators where id > ${after} order by id limit ${size}`,
        );
        docs = rows.map((r) => ({
          id: `n${r.id}`,
          narrator_id: n(r.id),
          name_ar: r.name_ar,
          name_norm: normalizeArabic(String(r.name_ar)),
          name_en: r.name_en,
          kunya: r.kunya,
          laqab: r.laqab,
          tabaqa: r.tabaqa,
          death_year_ah: r.death_year_ah,
        }));
        break;
      case 'dictionary':
        if (opts.book) return;
        // One document per CAMeL lemma; Lane articles are reached through the root.
        rows = await exec(
          db,
          sql`select id, lemma, lemma_norm, root, pos, gloss_en, gloss_ur, translit, freq from dictionary_entries
              where lexicon = 'camel' and id > ${after} and pos not in ('noun_prop', 'punc', 'digit')
              order by id limit ${size}`,
        );
        docs = rows.map((r) => ({
          id: `d${r.id}`,
          ar: r.lemma,
          ar_norm: r.lemma_norm,
          translit: r.translit ? String(r.translit).split(' ') : [],
          root: r.root ? String(r.root).replace(/#/g, '') : null,
          pos: r.pos,
          en: r.gloss_en,
          ur: r.gloss_ur,
          freq: n(r.freq),
        }));
        break;
    }
    if (docs.length) yield docs;
    if (rows.length < size) {
      if (scope === 'pages' && !pdfPhase) {
        pdfPhase = true;
        after = 0;
        continue;
      }
      return;
    }
    after = Number(rows.at(-1)!.id);
  }
}
