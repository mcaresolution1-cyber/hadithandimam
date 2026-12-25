import { sql, visibleBook, type Db } from '@hl/db';
import { chainNameKey, isChainName } from '@hl/shared';
import { rows } from '../lib/db.js';

type Env = Record<string, string | undefined>;

/*
 * Names as they appear in the chains (isnad_links.raw_name_ar). None is linked to a narrator
 * record yet: matching a spelling to a person is a scholarly judgement, so names are only folded
 * the way a reader would read them (vowel marks, honorifics in brackets, hamza and taʾ marbuta
 * variants), never merged into identities.
 */

/** The folding, in SQL, matching `chainNameKey` in @hl/shared. */
const KEY = (col: ReturnType<typeof sql>) =>
  sql`btrim(regexp_replace(translate(regexp_replace(regexp_replace(${col}, '\\([^)]*\\)', '', 'g'),
        '[\u064B-\u0652\u0670\u0640]', '', 'g'), 'أإآٱىة', 'اااايه'), '\\s+', ' ', 'g'))`;

const VISIBLE_LINKS = (env: Env) => sql`
  from isnad_links l join hadith h on h.id = l.hadith_id join chapters c on c.id = h.chapter_id
  join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
  join books b on b.id = v.book_id join sources s on s.id = b.source_id
  where ${visibleBook(env)}`;

type NameRow = { key: string; name: string; hadith: number };
const cache = new Map<string, { at: number; rows: NameRow[] }>();
const TTL = 10 * 60_000;

/** Every name in visible chains, grouped (about 9,000 rows); computed once per 10 minutes. */
async function allNames(db: Db, env: Env): Promise<NameRow[]> {
  const ck = String(env.ALLOW_NONCOMMERCIAL_SOURCES ?? '');
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < TTL) return hit.rows;
  const r = await rows<NameRow>(
    db,
    sql`with n as (
          select ${KEY(sql`l.raw_name_ar`)} as key, l.raw_name_ar as raw, l.hadith_id ${VISIBLE_LINKS(env)}
        )
        select key, count(distinct hadith_id)::int as hadith,
               (array_agg(raw order by length(raw)))[1] as name
        from n where key <> ''
        group by key order by 2 desc, key`,
  );
  const list = r
    .filter((x) => isChainName(x.key))
    .map((x) => ({
      key: x.key,
      name: x.name.replace(/\s*\([^)]*\)\s*/g, ' ').trim(),
      hadith: Number(x.hadith),
    }));
  cache.set(ck, { at: Date.now(), rows: list });
  return list;
}

/** Names in chains, most-cited first, optionally filtered by a fragment of the name. */
export async function chainNames(
  db: Db,
  env: Env,
  opts: { q?: string; offset?: number; limit?: number } = {},
) {
  const q = opts.q ? chainNameKey(opts.q) : '';
  const all = await allNames(db, env);
  const found = q ? all.filter((x) => x.key.includes(q)) : all;
  const offset = opts.offset ?? 0;
  return { total: found.length, items: found.slice(offset, offset + (opts.limit ?? 50)) };
}

/** Hadith whose chain has this (folded) name, in library order. */
export async function hadithByChainName(
  db: Db,
  env: Env,
  key: string,
  opts: { offset?: number; limit?: number } = {},
) {
  const k = chainNameKey(key);
  const r = await rows<Record<string, unknown>>(
    db,
    sql`select distinct on (h.id) h.id, h.number, left(coalesce(h.isnad_ar, h.text_ar_full), 240) as snippet,
               l.position, b.slug, b.title_ar, b.title_en, b.title_ur, v.number as v_no,
               count(*) over() as total
        ${VISIBLE_LINKS(env)} and ${KEY(sql`l.raw_name_ar`)} = ${k}
        order by h.id, l.position limit ${opts.limit ?? 20} offset ${opts.offset ?? 0}`,
  );
  return {
    total: Number(r[0]?.total ?? 0),
    items: r.map((x) => ({
      hadith: Number(x.id),
      number: (x.number as number) ?? null,
      position: Number(x.position),
      book: {
        slug: x.slug as string,
        title: {
          ar: (x.title_ar as string) ?? null,
          en: (x.title_en as string) ?? null,
          ur: (x.title_ur as string) ?? null,
        },
      },
      volume: (x.v_no as number) ?? null,
      snippet: String(x.snippet ?? ''),
    })),
  };
}
