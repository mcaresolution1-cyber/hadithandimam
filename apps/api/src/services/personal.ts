import { sql, type Db, type SQL } from '@hl/db';
import type { Locale } from '@hl/shared';
import { one, rows } from '../lib/db.js';
import { badRequest, notFound } from '../lib/errors.js';

/** Things a reader can bookmark, highlight, annotate or have open. */
export const PERSONAL_TYPES = [
  'book',
  'chapter',
  'hadith',
  'book_page',
  'pdf_page',
  'ayah',
  'dua',
] as const;
export type PersonalType = (typeof PERSONAL_TYPES)[number];
export interface EntityRef {
  type: PersonalType;
  id: number;
}

/** Where an entity sits, in platform-neutral terms clients turn into their own links. */
export interface Target {
  book?: string;
  volume?: number;
  section?: number;
  chapter?: number;
  page?: number;
  pdf?: number;
  hadith?: number;
  surah?: number;
  ayah?: number;
  dua?: string;
}
export interface Described {
  label: string;
  target: Target;
}

const pickT = (r: Record<string, unknown>, p: string, locale: Locale) =>
  ((r[`${p}_${locale}`] ?? r[`${p}_en`] ?? r[`${p}_ar`] ?? '') as string) || '';

/** Labels and targets for many entities at once (one query per type). */
export async function describe(
  db: Db,
  refs: EntityRef[],
  locale: Locale,
): Promise<Map<string, Described>> {
  const out = new Map<string, Described>();
  const by = (t: PersonalType) => [...new Set(refs.filter((r) => r.type === t).map((r) => r.id))];
  const list = (ids: number[]) =>
    sql.join(
      ids.map((i) => sql`${i}`),
      sql`, `,
    );
  const put = (t: PersonalType, id: unknown, d: Described) => out.set(`${t}:${Number(id)}`, d);

  const books = by('book');
  if (books.length)
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select id, slug, title_ar, title_en, title_ur from books where id in (${list(books)})`,
    ))
      put('book', r.id, { label: pickT(r, 'title', locale), target: { book: r.slug as string } });

  const chapters = by('chapter');
  if (chapters.length)
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select c.id, c.number, c.title_ar, c.title_en, c.title_ur, s.number as s_no, v.number as v_no, b.slug,
                 b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur
          from chapters c join sections s on s.id = c.section_id join volumes v on v.id = s.volume_id join books b on b.id = v.book_id
          where c.id in (${list(chapters)})`,
    ))
      put('chapter', r.id, {
        label: `${pickT(r, 'b_title', locale)} › ${pickT(r, 'title', locale) || r.number}`,
        target: {
          book: r.slug as string,
          volume: r.v_no as number,
          section: r.s_no as number,
          chapter: r.number as number,
        },
      });

  const hadith = by('hadith');
  if (hadith.length)
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select h.id, h.number, v.number as v_no, b.slug, b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur
          from hadith h join chapters c on c.id = h.chapter_id join sections s on s.id = c.section_id
          join volumes v on v.id = s.volume_id join books b on b.id = v.book_id where h.id in (${list(hadith)})`,
    ))
      put('hadith', r.id, {
        label: `${pickT(r, 'b_title', locale)} ${r.v_no}, #${r.number}`,
        target: { book: r.slug as string, hadith: Number(r.id) },
      });

  const pages = by('book_page');
  if (pages.length)
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select p.id, p.page_no, v.number as v_no, b.slug, b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur
          from book_pages p join books b on b.id = p.book_id left join volumes v on v.id = p.volume_id where p.id in (${list(pages)})`,
    ))
      put('book_page', r.id, {
        label: `${pickT(r, 'b_title', locale)} ${r.v_no ?? 1}:${r.page_no}`,
        target: {
          book: r.slug as string,
          volume: (r.v_no as number) ?? 1,
          page: r.page_no as number,
        },
      });

  const pdfPages = by('pdf_page');
  if (pdfPages.length)
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select p.id, p.page_no, p.pdf_id, b.slug, b.title_ar as b_title_ar, b.title_en as b_title_en, b.title_ur as b_title_ur
          from pdf_pages p join pdf_files f on f.id = p.pdf_id join books b on b.id = f.book_id where p.id in (${list(pdfPages)})`,
    ))
      put('pdf_page', r.id, {
        label: `${pickT(r, 'b_title', locale)} (PDF) p. ${r.page_no}`,
        target: { book: r.slug as string, pdf: Number(r.pdf_id), page: r.page_no as number },
      });

  const ayahs = by('ayah');
  if (ayahs.length)
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select a.id, a.ayah_no, s.number, s.name_ar, s.name_en, s.name_ur from ayahs a join surahs s on s.id = a.surah_id where a.id in (${list(ayahs)})`,
    ))
      put('ayah', r.id, {
        label: `${pickT(r, 'name', locale)} ${r.number}:${r.ayah_no}`,
        target: { surah: r.number as number, ayah: r.ayah_no as number },
      });

  const duas = by('dua');
  if (duas.length)
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select id, slug, title_ar, title_en, title_ur from duas where id in (${list(duas)})`,
    ))
      put('dua', r.id, { label: pickT(r, 'title', locale), target: { dua: r.slug as string } });

  return out;
}

const key = (t: string, id: unknown) => `${t}:${Number(id)}`;
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

/** Fails with 400 when an entity does not exist, so clients cannot store dangling references. */
export async function assertExists(db: Db, e: EntityRef) {
  const table: Record<PersonalType, SQL> = {
    book: sql`books`,
    chapter: sql`chapters`,
    hadith: sql`hadith`,
    book_page: sql`book_pages`,
    pdf_page: sql`pdf_pages`,
    ayah: sql`ayahs`,
    dua: sql`duas`,
  };
  const r = await one(db, sql`select 1 from ${table[e.type]} where id = ${e.id}`);
  if (!r) throw badRequest(`${e.type} ${e.id} does not exist`);
}

// ---------------------------------------------------------------- reads

type Row = Record<string, unknown>;

export async function listBookmarks(db: Db, userId: string, locale: Locale, since?: Date) {
  const rs = await rows<Row>(
    db,
    sql`select id, entity_type, entity_id, collection_id, created_at, updated_at, deleted_at from bookmarks
        where user_id = ${userId} and ${since ? sql`updated_at > ${since.toISOString()}::timestamptz` : sql`deleted_at is null`} order by created_at desc limit 2000`,
  );
  const d = await describe(
    db,
    rs
      .filter((r) => !r.deleted_at)
      .map((r) => ({ type: r.entity_type as PersonalType, id: Number(r.entity_id) })),
    locale,
  );
  return rs.map((r) => ({
    id: r.id as string,
    entity: { type: r.entity_type as PersonalType, id: Number(r.entity_id) },
    collectionId: (r.collection_id as string | null) ?? null,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
    deleted: !!r.deleted_at,
    ...(d.get(key(r.entity_type as string, r.entity_id)) ?? { label: '', target: {} }),
  }));
}

export async function listHighlights(
  db: Db,
  userId: string,
  filter: { entity?: EntityRef; since?: Date },
) {
  const rs = await rows<Row>(
    db,
    sql`select * from highlights where user_id = ${userId}
        ${filter.entity ? sql`and entity_type = ${filter.entity.type} and entity_id = ${filter.entity.id}` : sql``}
        and ${filter.since ? sql`updated_at > ${filter.since.toISOString()}::timestamptz` : sql`deleted_at is null`} order by created_at limit 5000`,
  );
  return rs.map((r) => ({
    id: r.id as string,
    entity: { type: r.entity_type as PersonalType, id: Number(r.entity_id) },
    lang: r.lang as string,
    start: r.start as number,
    end: r.end as number,
    color: r.color as string,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
    deleted: !!r.deleted_at,
  }));
}

export async function listNotes(
  db: Db,
  userId: string,
  locale: Locale,
  filter: { entity?: EntityRef; since?: Date },
) {
  const rs = await rows<Row>(
    db,
    sql`select * from notes where user_id = ${userId}
        ${filter.entity ? sql`and entity_type = ${filter.entity.type} and entity_id = ${filter.entity.id}` : sql``}
        and ${filter.since ? sql`updated_at > ${filter.since.toISOString()}::timestamptz` : sql`deleted_at is null`} order by updated_at desc limit 2000`,
  );
  const d = await describe(
    db,
    rs
      .filter((r) => !r.deleted_at)
      .map((r) => ({ type: r.entity_type as PersonalType, id: Number(r.entity_id) })),
    locale,
  );
  return rs.map((r) => ({
    id: r.id as string,
    entity: { type: r.entity_type as PersonalType, id: Number(r.entity_id) },
    bodyMd: r.body_md as string,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
    deleted: !!r.deleted_at,
    ...(d.get(key(r.entity_type as string, r.entity_id)) ?? { label: '', target: {} }),
  }));
}

export async function listCollections(db: Db, userId: string) {
  const rs = await rows<Row>(
    db,
    sql`select c.*, (select count(*)::int from bookmarks b where b.collection_id = c.id and b.deleted_at is null) as count
        from collections c where c.user_id = ${userId} and c.deleted_at is null order by c.name`,
  );
  return rs.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    isPublic: r.is_public as boolean,
    count: r.count as number,
    updatedAt: iso(r.updated_at)!,
  }));
}

export async function listProgress(db: Db, userId: string, locale: Locale, limit = 50) {
  const rs = await rows<Row>(
    db,
    sql`select p.*, b.slug, b.title_ar, b.title_en, b.title_ur from reading_progress p join books b on b.id = p.book_id
        where p.user_id = ${userId} order by p.updated_at desc limit ${limit}`,
  );
  const d = await describe(
    db,
    rs.map((r) => ({ type: r.last_entity_type as PersonalType, id: Number(r.last_entity_id) })),
    locale,
  );
  return rs.map((r) => {
    const at = d.get(key(r.last_entity_type as string, r.last_entity_id));
    return {
      book: { slug: r.slug as string, title: pickT(r, 'title', locale) },
      entity: { type: r.last_entity_type as PersonalType, id: Number(r.last_entity_id) },
      percent: r.percent as number,
      label: at?.label ?? '',
      target: at?.target ?? { book: r.slug as string },
      updatedAt: iso(r.updated_at)!,
    };
  });
}

export async function listHistory(
  db: Db,
  userId: string,
  locale: Locale,
  limit: number,
  before?: Date,
) {
  const rs = await rows<Row>(
    db,
    sql`select id, entity_type, entity_id, visited_at from reading_history where user_id = ${userId}
        ${before ? sql`and visited_at < ${before.toISOString()}::timestamptz` : sql``} order by visited_at desc limit ${limit}`,
  );
  const d = await describe(
    db,
    rs.map((r) => ({ type: r.entity_type as PersonalType, id: Number(r.entity_id) })),
    locale,
  );
  return rs.map((r) => ({
    id: r.id as string,
    entity: { type: r.entity_type as PersonalType, id: Number(r.entity_id) },
    visitedAt: iso(r.visited_at)!,
    ...(d.get(key(r.entity_type as string, r.entity_id)) ?? { label: '', target: {} }),
  }));
}

// ---------------------------------------------------------------- writes (last write wins by updatedAt)

export async function putBookmark(
  db: Db,
  userId: string,
  b: { entity: EntityRef; collectionId?: string | null; updatedAt?: Date; deleted?: boolean },
) {
  if (!b.deleted) await assertExists(db, b.entity);
  if (b.collectionId) await ownCollection(db, userId, b.collectionId);
  const at = (b.updatedAt ?? new Date()).toISOString();
  const r = await one<{ id: string }>(
    db,
    sql`insert into bookmarks (user_id, entity_type, entity_id, collection_id, updated_at, deleted_at)
        values (${userId}, ${b.entity.type}, ${b.entity.id}, ${b.collectionId ?? null}, ${at}::timestamptz, ${b.deleted ? at : null}::timestamptz)
        on conflict (user_id, entity_type, entity_id) do update
          set collection_id = excluded.collection_id, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
          where bookmarks.updated_at < excluded.updated_at
        returning id`,
  );
  return r?.id ?? null;
}

export async function deleteById(
  db: Db,
  table: 'bookmarks' | 'highlights' | 'notes' | 'collections',
  userId: string,
  id: string,
) {
  const t = sql.raw(table);
  const r = await one(
    db,
    sql`update ${t} set deleted_at = now(), updated_at = now() where id = ${id} and user_id = ${userId} and deleted_at is null returning id`,
  );
  if (!r) throw notFound('Item');
}

export async function putHighlight(
  db: Db,
  userId: string,
  h: {
    id?: string;
    entity: EntityRef;
    lang: string;
    start: number;
    end: number;
    color: string;
    updatedAt?: Date;
    deleted?: boolean;
  },
) {
  if (h.end <= h.start) throw badRequest('end must be after start');
  if (!h.deleted) await assertExists(db, h.entity);
  const at = (h.updatedAt ?? new Date()).toISOString();
  // Client-made ids let offline highlights sync; the user_id check stops one user touching another's row.
  const r = await one<{ id: string }>(
    db,
    sql`insert into highlights (id, user_id, entity_type, entity_id, lang, start, "end", color, updated_at, deleted_at)
        values (coalesce(${h.id ?? null}::uuid, gen_random_uuid()), ${userId}, ${h.entity.type}, ${h.entity.id}, ${h.lang}, ${h.start}, ${h.end}, ${h.color}, ${at}::timestamptz, ${h.deleted ? at : null}::timestamptz)
        on conflict (id) do update set lang = excluded.lang, start = excluded.start, "end" = excluded."end", color = excluded.color,
          updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
          where highlights.user_id = excluded.user_id and highlights.updated_at < excluded.updated_at
        returning id`,
  );
  return r?.id ?? null;
}

export async function putNote(
  db: Db,
  userId: string,
  n: { id?: string; entity: EntityRef; bodyMd: string; updatedAt?: Date; deleted?: boolean },
) {
  if (!n.deleted) await assertExists(db, n.entity);
  const at = (n.updatedAt ?? new Date()).toISOString();
  const r = await one<{ id: string }>(
    db,
    sql`insert into notes (id, user_id, entity_type, entity_id, body_md, updated_at, deleted_at)
        values (coalesce(${n.id ?? null}::uuid, gen_random_uuid()), ${userId}, ${n.entity.type}, ${n.entity.id}, ${n.bodyMd}, ${at}::timestamptz, ${n.deleted ? at : null}::timestamptz)
        on conflict (id) do update set body_md = excluded.body_md, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
          where notes.user_id = excluded.user_id and notes.updated_at < excluded.updated_at
        returning id`,
  );
  return r?.id ?? null;
}

async function ownCollection(db: Db, userId: string, id: string) {
  if (
    !(await one(
      db,
      sql`select 1 from collections where id = ${id} and user_id = ${userId} and deleted_at is null`,
    ))
  )
    throw notFound('Collection');
}

export async function createCollection(
  db: Db,
  userId: string,
  c: { name: string; isPublic: boolean },
) {
  const r = await one<{ id: string }>(
    db,
    sql`insert into collections (user_id, name, is_public) values (${userId}, ${c.name}, ${c.isPublic}) returning id`,
  );
  return r!.id;
}

export async function updateCollection(
  db: Db,
  userId: string,
  id: string,
  c: { name?: string; isPublic?: boolean },
) {
  await ownCollection(db, userId, id);
  await db.execute(
    sql`update collections set name = coalesce(${c.name ?? null}, name), is_public = coalesce(${c.isPublic ?? null}, is_public), updated_at = now() where id = ${id}`,
  );
}

/** Progress per book. The book is taken from the entity, so clients need not know book ids. */
export async function putProgress(
  db: Db,
  userId: string,
  p: { entity: EntityRef; percent: number; updatedAt?: Date },
) {
  const bookOf: Record<PersonalType, SQL> = {
    book: sql`select id from books where id = ${p.entity.id}`,
    chapter: sql`select v.book_id as id from chapters c join sections s on s.id = c.section_id join volumes v on v.id = s.volume_id where c.id = ${p.entity.id}`,
    hadith: sql`select v.book_id as id from hadith h join chapters c on c.id = h.chapter_id join sections s on s.id = c.section_id join volumes v on v.id = s.volume_id where h.id = ${p.entity.id}`,
    book_page: sql`select book_id as id from book_pages where id = ${p.entity.id}`,
    pdf_page: sql`select f.book_id as id from pdf_pages p join pdf_files f on f.id = p.pdf_id where p.id = ${p.entity.id}`,
    ayah: sql`select null::bigint as id`,
    dua: sql`select null::bigint as id`,
  };
  const b = await one<{ id: number | null }>(db, bookOf[p.entity.type]);
  if (!b?.id) throw badRequest('Progress is kept for books only');
  const at = (p.updatedAt ?? new Date()).toISOString();
  await db.execute(
    sql`insert into reading_progress (user_id, book_id, last_entity_type, last_entity_id, percent, updated_at)
        values (${userId}, ${b.id}, ${p.entity.type}, ${p.entity.id}, ${Math.max(0, Math.min(100, p.percent))}, ${at}::timestamptz)
        on conflict (user_id, book_id) do update set last_entity_type = excluded.last_entity_type, last_entity_id = excluded.last_entity_id,
          percent = excluded.percent, updated_at = excluded.updated_at where reading_progress.updated_at < excluded.updated_at`,
  );
}

export async function addHistory(
  db: Db,
  userId: string,
  h: { entity: EntityRef; visitedAt?: Date },
) {
  // Re-opening the same thing within 30 minutes moves the entry instead of adding a new one.
  const at = (h.visitedAt ?? new Date()).toISOString();
  const moved = await one(
    db,
    sql`update reading_history set visited_at = greatest(visited_at, ${at}::timestamptz) where user_id = ${userId} and entity_type = ${h.entity.type}
        and entity_id = ${h.entity.id} and visited_at > ${at}::timestamptz - interval '30 minutes' returning id`,
  );
  if (!moved)
    await db.execute(
      sql`insert into reading_history (user_id, entity_type, entity_id, visited_at) values (${userId}, ${h.entity.type}, ${h.entity.id}, ${at}::timestamptz)`,
    );
}

// ---------------------------------------------------------------- settings and notifications

export interface Settings {
  theme: string;
  fontAr: string;
  sizeAr: number;
  fontUr: string;
  sizeUr: number;
  sizeEn: number;
  lineSpacing: number;
  layout: string;
  numerals: string;
  uiLocale: string;
  translationsShown: string[];
  narratorPref: string | null;
  updatedAt: string;
}

export async function getSettings(db: Db, userId: string): Promise<Settings> {
  await db.execute(sql`insert into settings (user_id) values (${userId}) on conflict do nothing`);
  const r = (await one<Row>(db, sql`select * from settings where user_id = ${userId}`))!;
  return {
    theme: r.theme as string,
    fontAr: r.font_ar as string,
    sizeAr: r.size_ar as number,
    fontUr: r.font_ur as string,
    sizeUr: r.size_ur as number,
    sizeEn: r.size_en as number,
    lineSpacing: r.line_spacing as number,
    layout: r.layout as string,
    numerals: r.numerals as string,
    uiLocale: r.ui_locale as string,
    translationsShown: r.translations_shown as string[],
    narratorPref: (r.narrator_pref as string | null) ?? null,
    updatedAt: iso(r.updated_at)!,
  };
}

export async function putSettings(db: Db, userId: string, s: Partial<Omit<Settings, 'updatedAt'>>) {
  await getSettings(db, userId);
  const cols: Record<string, unknown> = {
    theme: s.theme,
    font_ar: s.fontAr,
    size_ar: s.sizeAr,
    font_ur: s.fontUr,
    size_ur: s.sizeUr,
    size_en: s.sizeEn,
    line_spacing: s.lineSpacing,
    layout: s.layout,
    numerals: s.numerals,
    ui_locale: s.uiLocale,
    translations_shown:
      s.translationsShown === undefined ? undefined : JSON.stringify(s.translationsShown),
    narrator_pref: s.narratorPref,
  };
  const sets = Object.entries(cols)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) =>
      k === 'translations_shown' ? sql`${sql.raw(k)} = ${v}::jsonb` : sql`${sql.raw(k)} = ${v}`,
    );
  if (sets.length)
    await db.execute(
      sql`update settings set ${sql.join(sets, sql`, `)}, updated_at = now() where user_id = ${userId}`,
    );
  return getSettings(db, userId);
}

export async function listNotifications(db: Db, userId: string) {
  const rs = await rows<Row>(
    db,
    sql`select * from notifications where user_id = ${userId} order by created_at desc limit 100`,
  );
  return rs.map((r) => ({
    id: r.id as string,
    type: r.type as string,
    payload: r.payload as Record<string, unknown>,
    readAt: iso(r.read_at),
    createdAt: iso(r.created_at)!,
  }));
}

export async function markNotificationsRead(db: Db, userId: string, ids?: string[]) {
  await db.execute(
    sql`update notifications set read_at = now() where user_id = ${userId} and read_at is null
        ${
          ids?.length
            ? sql`and id in (${sql.join(
                ids.map((i) => sql`${i}::uuid`),
                sql`, `,
              )})`
            : sql``
        }`,
  );
}
