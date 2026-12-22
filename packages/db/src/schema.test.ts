import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { freshDatabase, TEST_URL } from './test/helpers.js';
import { runMigrations } from './migrate.js';
import { seedBase, seedDev, SOURCE_REGISTER } from './seed/index.js';
import { books, sources } from './schema/index.js';
import type { Db } from './client.js';

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  const conn = await freshDatabase();
  db = conn.db;
  close = () => conn.client.end();
});
afterAll(async () => close?.());

/** Drizzle wraps driver errors; match against the Postgres message in `cause`. */
async function expectDbError(p: Promise<unknown>, pattern: RegExp) {
  const err = await p.then(
    () => null,
    (e: unknown) => e as Error & { cause?: Error },
  );
  expect(err, 'expected the query to fail').not.toBeNull();
  expect(`${err!.message} ${err!.cause?.message ?? ''}`).toMatch(pattern);
}

const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
const count = async (table: string) =>
  Number((await rows<{ n: string }>(sql.raw(`select count(*)::text as n from ${table}`)))[0]!.n);

const SPEC_TABLES =
  `sources authors books volumes sections chapters hadith book_pages translations graders
gradings narrators narrator_opinions isnad_links pdf_files pdf_pages chunks audio_tracks dictionary_entries
word_index glossary_terms surahs ayahs ayah_words duas users sessions accounts verification_tokens collections
bookmarks highlights notes reading_progress reading_history downloads settings notifications push_subscriptions
submissions book_requests ai_conversations ai_queries import_jobs sync_diffs audit_log`.split(
    /\s+/,
  );

describe('migrations', () => {
  it('create every table from the spec', async () => {
    const found = await rows<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = 'public'`,
    );
    const names = found.map((r) => r.table_name);
    for (const t of SPEC_TABLES) expect(names, t).toContain(t);
  });

  it('are idempotent', async () => {
    await expect(runMigrations(TEST_URL)).resolves.toBeUndefined();
  });

  it('index every foreign key column (leading column of some index)', async () => {
    const unindexed = await rows<{ tbl: string; col: string }>(sql`
      select c.conrelid::regclass::text as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace
        and not exists (
          select 1 from pg_index i
          where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
        )`);
    expect(unindexed).toEqual([]);
  });

  it('create the search and vector indexes', async () => {
    const idx = await rows<{ indexname: string; indexdef: string }>(
      sql`select indexname, indexdef from pg_indexes where schemaname = 'public'`,
    );
    const def = (name: string) => idx.find((i) => i.indexname === name)?.indexdef ?? '';
    expect(def('hadith_text_ar_norm_trgm_idx')).toMatch(/gin .*gin_trgm_ops/i);
    expect(def('pdf_pages_text_norm_trgm_idx')).toMatch(/gin_trgm_ops/);
    expect(def('chunks_tsv_idx')).toMatch(/USING gin/);
    expect(def('chunks_embedding_hnsw_idx')).toMatch(/USING hnsw .*vector_cosine_ops/);
    expect(def('hadith_external_ids_idx')).toMatch(/USING gin/);
    expect(def('reading_history_user_visited_idx')).toMatch(/visited_at DESC/);
    expect(def('translations_entity_lang_status_idx')).toContain('review_status');
  });
});

describe('seeds', () => {
  it('base seed is idempotent and loads the licence register', async () => {
    await seedBase(db, { adminEmail: 'Admin@Example.org' });
    await seedBase(db, { adminEmail: 'admin@example.org' });
    expect(await count('sources')).toBe(SOURCE_REGISTER.length);
    const admins = await rows<{ role: string }>(
      sql`select role from users where lower(email) = 'admin@example.org'`,
    );
    expect(admins).toEqual([{ role: 'admin' }]);
  });

  it('dev seed is idempotent', async () => {
    await seedDev(db);
    const before = await Promise.all(['books', 'chapters', 'hadith', 'translations'].map(count));
    await seedDev(db);
    const after = await Promise.all(['books', 'chapters', 'hadith', 'translations'].map(count));
    expect(after).toEqual(before);
    expect(before).toEqual([1, 2, 6, 6]);
  });

  it('marks fixture content clearly', async () => {
    const [b] = await db
      .select()
      .from(books)
      .where(sql`slug = 'fixture-book'`);
    expect(b?.titleEn).toMatch(/^\[FIXTURE\]/);
  });
});

describe('licence publish gate', () => {
  const sourceId = async (key: string) =>
    (
      await db
        .select({ id: sources.id })
        .from(sources)
        .where(sql`key = ${key}`)
    )[0]!.id;

  it('blocks publishing a book whose source is not cleared', async () => {
    const id = await sourceId('islamshia-shia-hadith');
    await expectDbError(
      db.insert(books).values({
        slug: 'gate-1',
        category: 'hadith',
        kind: 'structured',
        sourceId: id,
        status: 'published',
        license: 'x',
      }),
      /publish_gate: source permission .* is pending/,
    );
  });

  it('blocks publishing without a source', async () => {
    await expectDbError(
      db
        .insert(books)
        .values({ slug: 'gate-2', category: 'hadith', kind: 'structured', status: 'published' }),
      /no source record/,
    );
  });

  it('allows drafts from any source and publishing from a cleared one', async () => {
    const pending = await sourceId('shiavault-library');
    await db
      .insert(books)
      .values({ slug: 'gate-3', category: 'akhlaq', kind: 'text', sourceId: pending });
    await expectDbError(
      db.execute(sql`update books set status = 'published' where slug = 'gate-3'`),
      /publish_gate/,
    );

    const cleared = await sourceId('ciyoku-bookscollection');
    await db.execute(
      sql`update books set source_id = ${cleared}, status = 'published' where slug = 'gate-3'`,
    );
    const [b] = await db
      .select({ status: books.status })
      .from(books)
      .where(sql`slug = 'gate-3'`);
    expect(b?.status).toBe('published');
  });

  it('stops a source losing clearance while it has published books', async () => {
    await expectDbError(
      db.execute(
        sql`update sources set permission_status = 'pending' where key = 'ciyoku-bookscollection'`,
      ),
      /still has 1 published book/,
    );
  });
});

describe('constraints and triggers', () => {
  it('enforces unique hadith numbers per chapter', async () => {
    await expectDbError(
      db.execute(sql`insert into hadith (chapter_id, number, text_ar_full, text_ar_norm)
                     select chapter_id, number, 'x', 'x' from hadith limit 1`),
      /hadith_chapter_number_uq/,
    );
  });

  it('bumps updated_at on raw SQL updates', async () => {
    const [before] = await rows<{ u: string }>(
      sql`select updated_at::text as u from books where slug = 'gate-3'`,
    );
    await new Promise((r) => setTimeout(r, 20));
    await db.execute(sql`update books set title_en = 'changed' where slug = 'gate-3'`);
    const [after] = await rows<{ u: string }>(
      sql`select updated_at::text as u from books where slug = 'gate-3'`,
    );
    expect(after!.u > before!.u).toBe(true);
  });

  it('generates tsv and supports cosine vector search', async () => {
    const vec = (x: number) =>
      `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? x : 0.001)).join(',')}]`;
    await db.execute(sql`insert into chunks (entity_type, entity_id, lang, content, citation, embedding)
      values ('hadith', 1, 'en', 'seeking knowledge', '{"book":"B"}', ${vec(1)}::vector),
             ('hadith', 2, 'en', 'patience', '{"book":"B"}', ${vec(-1)}::vector)`);
    const hits = await rows<{ entity_id: string }>(
      sql`select entity_id::text from chunks order by embedding <=> ${vec(0.9)}::vector limit 1`,
    );
    expect(hits[0]!.entity_id).toBe('1');
    const fts = await rows<{ n: string }>(
      sql`select count(*)::text as n from chunks where tsv @@ plainto_tsquery('simple', 'knowledge')`,
    );
    expect(fts[0]!.n).toBe('1');
  });

  it('finds Arabic by trigram similarity on normalised text', async () => {
    const hits = await rows<{ n: string }>(
      sql`select count(*)::text as n from hadith where text_ar_norm like ${'%' + 'نص تجريبي' + '%'}`,
    );
    expect(Number(hits[0]!.n)).toBe(6);
  });
});
