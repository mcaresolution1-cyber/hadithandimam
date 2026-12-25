import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, schema, seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { groupVolume, gradingsOf, importThaqalaynNet, type TqNetHadith } from './thaqalayn-net.js';
import { fetchRaw } from './lib/raw.js';

/*
 * Against real excerpts (__fixtures__/thaqalayn-api-net): one Kamal al-Din chapter whose
 * thaqalayn.net URLs repeat for different narrations, and five Faqih vol. 5 rows, two graded
 * with the Persian spelling ضعیف.
 */
let db: Db;
let close: () => Promise<void>;
const rows = async (id: string) =>
  JSON.parse(
    (await fetchRaw('thaqalayn-api-net', `${id}.json`, 'http://unused.invalid')).body.toString(),
  ) as TqNetHadith[];

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'tqnet' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
});
afterAll(async () => close?.());

describe('thaqalayn.net books', () => {
  it('numbers hadith by order in the chapter, not by the repeated URL number', async () => {
    const { chapters, skipped } = groupVolume(await rows('Kamal-al-Din-wa-Tamam-al-Nima-Saduq'));
    expect(skipped).toBe(0);
    expect(chapters).toHaveLength(1);
    expect(chapters[0]!.hadith.map((h) => h.id)).toEqual([114, 115, 116, 117, 118]);
  });

  it('reads every grader from gradingsFull, with the reference', async () => {
    const t = await rows('Tahdhib-al-Ahkam-Volume-1-Tusi');
    expect(gradingsOf(t.find((x) => x.id === 2)!)).toEqual([
      {
        grader: 'Shaykh Baqir al-Behbudi',
        gradeAr: 'صحيح',
        gradeEn: 'Ṣaḥīḥ',
        reference: 'Ṣaḥīḥ al-Tahdhīb, p. 34',
      },
      {
        grader: 'Ali Akbar al-Ghaffari',
        gradeAr: 'صحيح ظاهراً',
        gradeEn: 'apparently authentic',
        reference: 'Tahdhīb al-Aḥkām fī Sharḥ al-Muqniʿah, vol. 1, p. 5',
      },
    ]);
    // Falls back to the single-grade fields, ignoring empty and "None".
    const f = await rows('Man-La-Yahduruh-al-Faqih-Volume-5-Saduq');
    const one = { ...f.find((x) => x.id === 36)!, gradingsFull: [] };
    expect(gradingsOf(one)).toEqual([{ grader: 'Shaykh Asif al-Mohseni', gradeAr: 'ضعیف' }]);
  });

  it('imports, publishes under Thaqalayn, moves a text edition aside, and is idempotent', async () => {
    // An Arabic-only text edition already holds the slug, as BooksCollection's did.
    const [bc] = await db
      .select()
      .from(schema.sources)
      .where(eq(schema.sources.key, 'ciyoku-bookscollection'));
    await db.insert(schema.books).values({
      slug: 'kamal-al-din',
      titleEn: 'Kamal al-Din (text edition) [TEST]',
      category: 'hadith',
      kind: 'text',
      sourceId: bc!.id,
      license: 'MIT',
      status: 'published',
    });

    const first = await importThaqalaynNet(db, { book: 'kamal-al-din', quiet: true });
    await importThaqalaynNet(db, { book: 'man-la-yahduruhu-al-faqih', volume: 5, quiet: true });
    await importThaqalaynNet(db, { book: 'tahdhib-al-ahkam', volume: 1, quiet: true });
    expect(first).toMatchObject({ hadith: 5, translations_en: 5, text_editions_renamed: 1 });

    const books = await db.execute(sql`
      select b.slug, b.kind, b.status, s.key as source from books b join sources s on s.id = b.source_id
      where b.slug like 'kamal-al-din%' or b.slug like 'man-la%' or b.slug like 'tahdhib%'
      order by b.slug`);
    expect(books).toEqual([
      { slug: 'kamal-al-din', kind: 'structured', status: 'published', source: 'thaqalayn' },
      {
        slug: 'kamal-al-din-text',
        kind: 'text',
        status: 'published',
        source: 'ciyoku-bookscollection',
      },
      {
        slug: 'man-la-yahduruhu-al-faqih',
        kind: 'structured',
        status: 'published',
        source: 'thaqalayn',
      },
      { slug: 'tahdhib-al-ahkam', kind: 'structured', status: 'published', source: 'thaqalayn' },
    ]);

    const [h] = await db.execute<{
      number: number;
      url: string;
      translator: string;
      n: number;
    }>(sql`
      select h.number, h.source_ref->>'url' as url, t.translator,
        (select count(*)::int from hadith h2 where h2.chapter_id = h.chapter_id) as n
      from hadith h join translations t on t.entity_type = 'hadith' and t.entity_id = h.id
      join chapters c on c.id = h.chapter_id join sections s on s.id = c.section_id
      join volumes v on v.id = s.volume_id join books b on b.id = v.book_id
      where b.slug = 'kamal-al-din' and h.number = 2`);
    expect(h).toEqual({
      number: 2,
      url: 'https://thaqalayn.net/hadith/39/2/22/1',
      translator: 'Sayyid Athar Husain S. H. Rizvi',
      n: 5,
    });

    const grades = await db.execute<{
      grader: string;
      grade_code: string | null;
      grade_en: string;
      reference: string;
      n: number;
    }>(sql`
      select gr.name_en as grader, g.grade_code, g.grade_en, g.reference, count(*)::int as n
      from gradings g join graders gr on gr.id = g.grader_id group by 1, 2, 3, 4 order by 1, 2 nulls last, 3`);
    expect(grades).toEqual([
      {
        grader: 'Ali Akbar al-Ghaffari',
        grade_code: 'sahih',
        grade_en: 'apparently authentic',
        reference: 'Tahdhīb al-Aḥkām fī Sharḥ al-Muqniʿah, vol. 1, p. 5',
        n: 1,
      },
      {
        grader: 'Ali Akbar al-Ghaffari',
        grade_code: 'muwaththaq',
        grade_en: 'Muwaththaq',
        reference: 'Tahdhīb al-Aḥkām fī Sharḥ al-Muqniʿah, vol. 1, p. 5',
        n: 1,
      },
      {
        grader: 'Shaykh Asif al-Mohseni',
        grade_code: 'daif',
        grade_en: "Da'if",
        reference: 'Buḥūth fī ʿilm al-rijāl',
        n: 2,
      },
      {
        grader: 'Shaykh Asif al-Mohseni',
        grade_code: null,
        grade_en: null,
        reference: 'Buḥūth fī ʿilm al-rijāl',
        n: 2,
      },
      {
        grader: 'Shaykh Baqir al-Behbudi',
        grade_code: 'sahih',
        grade_en: 'Sahih',
        reference: 'Ṣaḥīḥ al-Tahdhīb, p. 34',
        n: 2,
      },
    ]);

    const count = async () =>
      (await db.execute<{ n: number }>(sql`select count(*)::int as n from hadith`))[0]!.n;
    const before = await count();
    const again = await importThaqalaynNet(db, { book: 'kamal-al-din', quiet: true });
    expect(again.text_editions_renamed).toBeUndefined();
    expect(await count()).toBe(before);
  });
});
