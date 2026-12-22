import { sql, type Db } from '@hl/db';
import { normalizeArabic } from '@hl/shared';
import { fetchRaw, type FetchOptions } from './lib/raw.js';
import { splitIsnad } from './lib/isnad.js';
import { stripLeadingNumber } from './lib/text.js';
import {
  pairChapter,
  placeVolume,
  THAQALAYN_API,
  type TqBookListItem,
  type TqVolumeExport,
} from './thaqalayn.js';

/** One proposed change, stored in sync_diffs.diff and applied only after an admin approves it. */
export type SyncChange =
  | {
      op: 'update';
      field: 'text_ar_full' | 'translation_en';
      path: string;
      book: string;
      before: string | null;
      after: string;
      translator?: string;
    }
  | {
      op: 'insert';
      path: string;
      book: string;
      chapterId: number;
      number: number;
      ar: string;
      en: string | null;
      translator: string;
    }
  | { op: 'missing'; path: string; book: string; before: string };

export interface SyncOptions extends FetchOptions {
  book?: string;
  /** Compare every volume, not only those whose Thaqalayn version changed. */
  full?: boolean;
  /** Folder under data/raw/thaqalayn/sync/ for this run's downloads (default: today's date). */
  stamp?: string;
  /** Tests: provide the list and volumes instead of downloading them. */
  list?: () => Promise<TqBookListItem[]>;
  volume?: (id: number) => Promise<TqVolumeExport>;
  log?: (m: string) => void;
}

interface DbHadith {
  id: number;
  sec: number;
  ch: number;
  number: number;
  text_ar_full: string;
  en: string | null;
  chapter_id: number;
}

/**
 * Monthly sync (spec §5): download each imported Thaqalayn volume again into a dated folder (the
 * earlier copy is kept), compare it with the database, and record differences in sync_diffs as
 * pending. Nothing in the library changes until an admin approves a diff.
 */
export async function syncThaqalayn(db: Db, o: SyncOptions = {}) {
  const log = o.log ?? (() => {});
  const stamp = o.stamp ?? new Date().toISOString().slice(0, 10);
  const opts = { ...o, refresh: false };
  const list =
    (await o.list?.()) ??
    (
      JSON.parse(
        (
          await fetchRaw('thaqalayn', `sync/${stamp}/books.json`, `${THAQALAYN_API}/books`, opts)
        ).body.toString('utf8'),
      ) as { books: TqBookListItem[] }
    ).books;
  const loadVolume =
    o.volume ??
    (async (id: number) =>
      JSON.parse(
        (
          await fetchRaw(
            'thaqalayn',
            `sync/${stamp}/book-${id}.json`,
            `${THAQALAYN_API}/book/${id}`,
            opts,
          )
        ).body.toString('utf8'),
      ) as TqVolumeExport);

  const [source] = (await db.execute(
    sql`select id from sources where key = 'thaqalayn'`,
  )) as unknown as { id: number }[];
  if (!source) throw new Error('Thaqalayn source missing: run the seed first');
  const ours = (await db.execute(sql`
    select v.id, v.number, b.slug, v.external_ids from volumes v join books b on b.id = v.book_id
    where b.source_id = ${source.id} and v.external_ids ? 'thaqalayn'
    ${o.book ? sql`and b.slug = ${o.book}` : sql``}`)) as unknown as {
    id: number;
    number: number;
    slug: string;
    external_ids: { thaqalayn: number; thaqalaynVersion?: number };
  }[];

  const stats = { volumes_checked: 0, volumes_unchanged: 0, diffs: 0, new_upstream_volumes: 0 };
  const byTqId = new Map(ours.map((v) => [Number(v.external_ids.thaqalayn), v]));
  for (const item of list) {
    const vol = byTqId.get(item.id);
    if (!vol) {
      if (!o.book || placeVolume(item).slug === o.book) stats.new_upstream_volumes++;
      continue;
    }
    if (!o.full && vol.external_ids.thaqalaynVersion === item.version) {
      stats.volumes_unchanged++;
      continue;
    }
    stats.volumes_checked++;
    const data = await loadVolume(item.id);
    const changes = await diffVolume(db, vol.id, vol.slug, item, data);
    for (const c of changes) {
      const entityId = 'id' in c ? (c as { id?: number }).id : undefined;
      await recordDiff(db, source.id, entityId ?? null, c.change);
    }
    stats.diffs += changes.length;
    // Remember the version compared, so the same upstream change is proposed only once.
    await db.execute(
      sql`update volumes set external_ids = external_ids || ${JSON.stringify({
        thaqalaynVersion: item.version,
        syncedAt: stamp,
      })}::jsonb where id = ${vol.id}`,
    );
    log(`${vol.slug} v${vol.number}: ${changes.length} differences`);
  }
  return stats;
}

async function recordDiff(db: Db, sourceId: number, entityId: number | null, change: SyncChange) {
  // A newer proposal for the same row and field replaces an older one still pending.
  const field = change.op === 'update' ? change.field : change.op;
  await db.execute(sql`delete from sync_diffs where source_id = ${sourceId} and status = 'pending'
    and diff->>'path' = ${change.path} and coalesce(diff->>'field', diff->>'op') = ${field}`);
  await db.execute(sql`insert into sync_diffs (source_id, entity_type, entity_id, diff)
    values (${sourceId}, 'hadith', ${entityId}, ${JSON.stringify(change)}::jsonb)`);
}

export async function diffVolume(
  db: Db,
  volumeId: number,
  book: string,
  item: TqBookListItem,
  data: TqVolumeExport,
) {
  const current = (await db.execute(sql`
    select h.id, se.number as sec, c.number as ch, h.number, h.text_ar_full, c.id as chapter_id,
      (select t.text from translations t where t.entity_type = 'hadith' and t.entity_id = h.id
        and t.lang = 'en' and t.origin = 'published' and t.translator = ${item.translator}) as en
    from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
    where se.volume_id = ${volumeId}`)) as unknown as DbHadith[];
  const chapters = (await db.execute(sql`select c.id, se.number as sec, c.number as ch
    from chapters c join sections se on se.id = c.section_id where se.volume_id = ${volumeId}`)) as unknown as {
    id: number;
    sec: number;
    ch: number;
  }[];
  const key = (sec: number, ch: number, no: number) => `${sec}/${ch}/${no}`;
  const have = new Map(current.map((h) => [key(h.sec, h.ch, h.number), h]));
  const chapterId = new Map(chapters.map((c) => [`${c.sec}/${c.ch}`, Number(c.id)]));
  const seen = new Set<string>();
  const out: { id?: number; change: SyncChange }[] = [];

  for (const sec of data.sections) {
    for (const [i, ch] of sec.chapters.entries()) {
      for (const [no, pair] of pairChapter(ch)) {
        if (!pair.ar) continue;
        const k = key(sec.sectionNumber, i + 1, no);
        seen.add(k);
        const path = `${item.id}/${sec.sectionNumber}/${ch.number}/${no}`;
        const ar = stripLeadingNumber(pair.ar.content);
        const en = pair.en?.content?.trim() ? stripLeadingNumber(pair.en.content) : null;
        const h = have.get(k);
        if (!h) {
          const cid = chapterId.get(`${sec.sectionNumber}/${i + 1}`);
          // A new chapter needs a full import; a new hadith in a known chapter can be approved here.
          if (cid)
            out.push({
              change: {
                op: 'insert',
                path,
                book,
                chapterId: cid,
                number: no,
                ar,
                en,
                translator: item.translator,
              },
            });
          continue;
        }
        if (h.text_ar_full !== ar)
          out.push({
            id: Number(h.id),
            change: {
              op: 'update',
              field: 'text_ar_full',
              path,
              book,
              before: h.text_ar_full,
              after: ar,
            },
          });
        if (en && h.en !== en)
          out.push({
            id: Number(h.id),
            change: {
              op: 'update',
              field: 'translation_en',
              path,
              book,
              before: h.en,
              after: en,
              translator: item.translator,
            },
          });
      }
    }
  }
  for (const [k, h] of have)
    if (!seen.has(k))
      out.push({
        id: Number(h.id),
        change: { op: 'missing', path: `${item.id}/${k}`, book, before: h.text_ar_full },
      });
  return out;
}

export class StaleDiffError extends Error {}

/**
 * Applies (approve) or closes (reject) one pending diff, with an audit entry. Throws
 * StaleDiffError when the row changed since the diff was made.
 */
export async function decideSyncDiff(
  db: Db,
  id: number,
  d: { approve: boolean; userId: string },
): Promise<{ book: string; status: 'approved' | 'rejected' }> {
  return db.transaction(async (tx) => {
    const [row] = (await tx.execute(
      sql`select id, source_id, entity_id, diff, status from sync_diffs where id = ${id} for update`,
    )) as unknown as {
      id: number;
      source_id: number;
      entity_id: number | null;
      diff: SyncChange;
      status: string;
    }[];
    if (!row) throw new Error('not_found');
    if (row.status !== 'pending') throw new StaleDiffError(`Diff already ${row.status}`);
    const c = row.diff;
    const status = d.approve ? 'approved' : 'rejected';
    if (d.approve) {
      if (c.op === 'update' && c.field === 'text_ar_full') {
        const [h] = (await tx.execute(
          sql`select text_ar_full from hadith where id = ${row.entity_id}`,
        )) as unknown as { text_ar_full: string }[];
        if (!h || h.text_ar_full !== c.before)
          throw new StaleDiffError('The hadith changed since this diff was made');
        const split = splitIsnad(c.after);
        await tx.execute(sql`update hadith set text_ar_full = ${c.after}, text_ar_norm = ${normalizeArabic(c.after)},
          isnad_ar = ${split.isnad}, matn_ar = ${split.matn} where id = ${row.entity_id}`);
      } else if (c.op === 'update' && c.field === 'translation_en') {
        await tx.execute(sql`insert into translations (entity_type, entity_id, lang, text, translator, origin,
            review_status, source_id)
          values ('hadith', ${row.entity_id}, 'en', ${c.after}, ${c.translator ?? ''}, 'published', 'approved', ${row.source_id})
          on conflict (entity_type, entity_id, lang, translator, origin) do update set text = excluded.text`);
      } else if (c.op === 'insert') {
        const split = splitIsnad(c.ar);
        const [h] =
          (await tx.execute(sql`insert into hadith (chapter_id, number, isnad_ar, matn_ar, text_ar_full,
            text_ar_norm, source_ref, external_ids)
          values (${c.chapterId}, ${c.number}, ${split.isnad}, ${split.matn}, ${c.ar}, ${normalizeArabic(c.ar)},
            ${JSON.stringify({ url: `https://thaqalayn.net/hadith/${c.path}`, isnadSplit: split.isnad ? 'heuristic' : 'none' })}::jsonb,
            ${JSON.stringify({ thaqalayn: c.path })}::jsonb)
          on conflict (chapter_id, number) do nothing returning id`)) as unknown as {
            id: number;
          }[];
        if (!h) throw new StaleDiffError('A hadith with this number already exists');
        if (c.en)
          await tx.execute(sql`insert into translations (entity_type, entity_id, lang, text, translator, origin,
              review_status, source_id)
            values ('hadith', ${h.id}, 'en', ${c.en}, ${c.translator}, 'published', 'approved', ${row.source_id})`);
      }
      // 'missing' is informational: approving it records that an admin saw it; nothing is deleted.
      if (c.op !== 'missing')
        await tx.execute(
          sql`update books set content_version = content_version + 1 where slug = ${c.book}`,
        );
    }
    await tx.execute(sql`update sync_diffs set status = ${status}, decided_by = ${d.userId}, decided_at = now()
      where id = ${id}`);
    await tx.execute(sql`insert into audit_log (actor_id, action, entity_type, entity_id, before, after)
      values (${d.userId}, ${`sync.${status}`}, 'sync_diff', ${String(id)}, ${JSON.stringify(c)}::jsonb, null)`);
    return { book: c.book, status };
  });
}
