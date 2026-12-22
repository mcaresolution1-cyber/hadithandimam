import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema, seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { importThaqalayn, pairChapter, placeVolume } from './thaqalayn.js';
import { importTanzil } from './tanzil.js';
import { importFawazQuran } from './fawaz-quran.js';
import { importBooksCollection, parseVolumeText, volumeOrder } from './bookscollection.js';
import { BOOKSCOLLECTION_BOOKS } from './bookscollection-meta.js';
import { THAQALAYN_BOOKS } from './thaqalayn-meta.js';
import { RAW_DIR } from './lib/raw.js';

let db: Db;
let close: () => Promise<void>;
const BOOKS_DIR = `${RAW_DIR}/bookscollection`;

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'data' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
});
afterAll(async () => close?.());

const TABLES = [
  'books',
  'volumes',
  'sections',
  'chapters',
  'hadith',
  'translations',
  'gradings',
  'graders',
  'isnad_links',
  'authors',
  'surahs',
  'ayahs',
  'book_pages',
];
async function counts() {
  const out: Record<string, number> = {};
  for (const t of TABLES) {
    const r = (await db.execute(sql.raw(`select count(*)::int as n from ${t}`))) as unknown as {
      n: number;
    }[];
    out[t] = r[0]!.n;
  }
  return out;
}

async function importEverything() {
  await importThaqalayn(db, { quiet: true });
  await importTanzil(db, { quiet: true });
  await importFawazQuran(db, {
    quiet: true,
    editions: ['urd-syedzeeshanhaid', 'eng-aliquliqarai'],
    minAyahs: 13,
  });
  await importBooksCollection(db, { quiet: true, booksDir: BOOKS_DIR });
}

describe('importers', () => {
  it('are idempotent: running twice leaves every row count unchanged', async () => {
    await importEverything();
    const first = await counts();
    await importEverything();
    expect(await counts()).toEqual(first);
    expect(first.hadith).toBeGreaterThan(0);
    expect(first.ayahs).toBe(13); // 7 + 6
    expect(first.book_pages).toBeGreaterThan(0);
  });

  it('records every job with stats', async () => {
    const jobs = await db.select().from(schema.importJobs);
    expect(jobs.length).toBe(8);
    expect(jobs.every((j) => j.status === 'succeeded' && Object.keys(j.stats).length > 0)).toBe(
      true,
    );
    const [src] = await db
      .select()
      .from(schema.sources)
      .where(sql`key = 'thaqalayn'`);
    expect(src?.importedAt).toBeTruthy();
    expect(src?.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it('attaches source and licence to every imported book, all publishable', async () => {
    const rows = (await db.execute(sql`
      select b.slug, b.status, b.license, s.key, s.permission_status
      from books b join sources s on s.id = b.source_id`)) as unknown as {
      slug: string;
      status: string;
      license: string;
      key: string;
      permission_status: string;
    }[];
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.license).toBeTruthy();
      expect(r.permission_status).toBe('cleared');
    }
    expect(rows.map((r) => r.slug).sort()).toEqual([
      'al-ajurrumiyya',
      'al-kafi',
      'awzan-al-maqadir',
      'nahj-al-balagha',
    ]);
  });

  it('keeps every Arabic hadith, even when chapter numbers repeat, and skips empty rows', async () => {
    // Fixture: Al-Kafi has 4 chapters (one with a repeated number) and Nahj 1 chapter.
    const rows = (await db.execute(sql`
      select b.slug, count(distinct c.id)::int as chapters, count(h.id)::int as hadith
      from books b join volumes v on v.book_id = b.id join sections s on s.volume_id = v.id
      join chapters c on c.section_id = s.id left join hadith h on h.chapter_id = c.id
      where b.kind = 'structured' group by b.slug order by b.slug`)) as unknown as {
      slug: string;
      chapters: number;
      hadith: number;
    }[];
    expect(rows).toEqual([
      { slug: 'al-kafi', chapters: 4, hadith: 12 },
      { slug: 'nahj-al-balagha', chapters: 1, hadith: 3 },
    ]);
  });

  it('stores English with its translator, gradings with codes, and the chain separately', async () => {
    const [h] = (await db.execute(sql`
      select h.isnad_ar, h.matn_ar, h.text_ar_norm, h.external_ids, t.translator, t.origin, t.review_status
      from hadith h join translations t on t.entity_type = 'hadith' and t.entity_id = h.id and t.lang = 'en'
      where h.isnad_ar is not null limit 1`)) as unknown as Record<string, unknown>[];
    expect(h!.translator).toBe('Shaykh Muhammad Sarwar');
    expect(h!.origin).toBe('published');
    expect(h!.text_ar_norm).not.toMatch(/[\u064B-\u0652]/); // no harakat in the search column
    expect((h!.external_ids as { thaqalayn: string }).thaqalayn).toMatch(/^1\/\d+\/\d+\/\d+$/);
    const grades = (await db.execute(
      sql`select distinct grade_code from gradings where grade_code is not null`,
    )) as unknown as unknown[];
    expect(grades.length).toBeGreaterThan(0);
    const fr = (await db.execute(
      sql`select count(*)::int as n from translations where lang = 'fr'`,
    )) as unknown as { n: number }[];
    expect(fr[0]!.n).toBe(0);
  });

  it('imports Quran text verbatim with labelled translations', async () => {
    const [a] = (await db.execute(sql`
      select a.text_uthmani, a.text_indopak, a.text_norm,
        (select count(*)::int from translations t where t.entity_type = 'ayah' and t.entity_id = a.id) as tr
      from ayahs a where a.verse_key = '1:1'`)) as unknown as {
      text_uthmani: string;
      text_indopak: string;
      text_norm: string;
      tr: number;
    }[];
    const line = readFileSync(`${RAW_DIR}/tanzil/quran-uthmani.txt`, 'utf8')
      .split('\n')
      .find((l) => l.startsWith('1|1|'))!;
    expect(a!.text_uthmani).toBe(line.slice(4)); // byte-for-byte as Tanzil ships it
    expect(a!.text_indopak).toBeTruthy();
    expect(a!.text_norm).toBe('بسم الله الرحمن الرحيم');
    expect(a!.tr).toBe(2);
  });
});

describe('parsers and metadata', () => {
  it('pairs Arabic and English rows and ignores other languages', () => {
    const pairs = pairChapter({
      id: 1,
      name: 'x',
      number: 1,
      hadiths: [
        { id: 1, number: 1, content: 'ع', language: 'AR' },
        { id: 2, number: 1, content: 'e', language: 'EN' },
        { id: 3, number: 2, content: 'f', language: 'FR' },
        { id: 4, number: 3, content: null as unknown as string, language: 'AR' },
      ],
    });
    expect(pairs.map(([n, p]) => [n, !!p.ar, !!p.en])).toEqual([[1, true, true]]);
  });

  it('splits text books into chapters and pages', () => {
    const v = parseVolumeText(
      'عنوان\n\nتأليف\n\nفلان\nPAGE_SEPARATOR\n## باب ١\nنص\nPAGE_SEPARATOR\nتتمة\n## باب ٢\nنص',
    );
    expect(v.author).toBe('فلان');
    expect(v.chapters).toEqual(['باب ١', 'باب ٢']);
    expect(v.pages.map((p) => [p.pageNo, p.chapter])).toEqual([
      [1, null],
      [2, 0],
      [3, 0],
    ]);
    // Chapter 2 starts on page 3, which belongs to chapter 1 because it opens with chapter 1 text.
    expect(v.chapterPages).toEqual([2, 3]);
  });

  it('records the start page of chapters that share a page', () => {
    const v = parseVolumeText('x\nPAGE_SEPARATOR\n## أ\nنص\n## ب\nنص\nPAGE_SEPARATOR\nنص');
    expect(v.chapterPages).toEqual([2, 2]);
    expect(v.pages.map((p) => p.chapter)).toEqual([null, 0, 1]);
  });

  it('orders volume files', () => {
    expect(volumeOrder(['book10.txt', 'book.txt', 'book2.txt', 'extra.txt'])).toEqual([
      { file: 'book.txt', volume: 1 },
      { file: 'book2.txt', volume: 2 },
      { file: 'book10.txt', volume: 10 },
      { file: 'extra.txt', volume: 11 },
    ]);
  });

  it('has unique slugs across both sources', () => {
    const tq = new Set(Object.values(THAQALAYN_BOOKS).map((b) => b.slug));
    const bc = Object.values(BOOKSCOLLECTION_BOOKS).map((b) => b.slug);
    expect(new Set(bc).size).toBe(bc.length);
    expect(bc.filter((s) => tq.has(s))).toEqual([]);
  });

  it('groups Thaqalayn volumes into books', () => {
    const item = {
      id: 3,
      version: 1,
      name: 'Al-Kafi - Volume 3',
      alt_title: '',
      author: '',
      translator: '',
    };
    expect(placeVolume(item)).toMatchObject({ slug: 'al-kafi', volume: 3 });
    const unknown = {
      id: 99,
      version: 1,
      name: 'New Book - Volume 2',
      alt_title: '',
      author: 'Shaykh X al-Tusi',
      translator: '',
    };
    expect(placeVolume(unknown)).toMatchObject({ slug: 'new-book-al-tusi', volume: 2 });
  });
});
