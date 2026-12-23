import { sql, type Db } from '@hl/db';
import { rows } from './db.js';

export interface TranslationRow {
  id: number;
  entity_id: number;
  lang: string;
  text: string;
  translator: string;
  origin: 'published' | 'machine' | 'community';
  review_status: 'pending' | 'approved' | 'rejected';
  source_key: string | null;
  source_name: string | null;
  source_license: string | null;
  reviewer_name: string | null;
  reviewed_at: string | null;
}

export function translationLabel(
  origin: TranslationRow['origin'],
  status: TranslationRow['review_status'],
) {
  if (status === 'rejected') return { kind: 'rejected' as const, text: 'Rejected' };
  if (origin === 'machine')
    return status === 'approved'
      ? { kind: 'machine_approved' as const, text: 'Machine translated · reviewed' }
      : { kind: 'machine_pending' as const, text: 'Machine translated · pending review' };
  if (origin === 'community') return { kind: 'community' as const, text: 'Community translation' };
  return { kind: 'published' as const, text: 'Published translation' };
}

export function toTranslation(r: TranslationRow) {
  return {
    id: Number(r.id),
    lang: r.lang,
    text: r.text,
    translator: r.translator || null,
    origin: r.origin,
    reviewStatus: r.review_status,
    label: translationLabel(r.origin, r.review_status),
    source: r.source_key
      ? { key: r.source_key, name: r.source_name!, license: r.source_license }
      : null,
    // Reviewer credit (spec §7): shown on approved machine and community translations.
    reviewedBy:
      r.review_status === 'approved' && r.origin !== 'published' && r.reviewed_at
        ? { name: r.reviewer_name || 'Reviewer', at: new Date(r.reviewed_at).toISOString() }
        : null,
  };
}

/**
 * Readers never see dev-fallback placeholders (made without an AI key): they are not
 * translations. They stay in the admin review queue, labelled.
 */
export const notPlaceholder = sql`t.model is distinct from 'dev-fallback'`;

/**
 * Translations for many entities at once, grouped by entity id. Rejected rows and dev-fallback
 * placeholders are never served.
 * Ordered: approved before pending, published before machine, so clients can take the first.
 */
export async function translationsFor(
  db: Db,
  entityType: 'hadith' | 'ayah' | 'dua' | 'chapter' | 'book',
  ids: number[],
  langs: string[] | null,
  translators?: string[] | null,
) {
  const out = new Map<number, ReturnType<typeof toTranslation>[]>();
  if (!ids.length) return out;
  const result = await rows<TranslationRow>(
    db,
    sql`select t.id, t.entity_id, t.lang, t.text, t.translator, t.origin, t.review_status,
               s.key as source_key, s.name as source_name, s.license as source_license,
               u.name as reviewer_name, t.reviewed_at
        from translations t left join sources s on s.id = t.source_id
        left join users u on u.id = t.reviewed_by
        where t.entity_type = ${entityType}
          and t.entity_id in ${ids}
          and t.review_status <> 'rejected' and ${notPlaceholder}
          ${langs?.length ? sql`and t.lang in ${langs}` : sql``}
          ${translators?.length ? sql`and t.translator in ${translators}` : sql``}
        order by t.entity_id, (t.review_status = 'approved') desc, (t.origin = 'published') desc, t.lang, t.translator`,
  );
  for (const r of result) {
    const id = Number(r.entity_id);
    if (!out.has(id)) out.set(id, []);
    out.get(id)!.push(toTranslation(r));
  }
  return out;
}
