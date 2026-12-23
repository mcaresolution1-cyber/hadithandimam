import { sql, type Db } from '@hl/db';
import { tidyApostrophes } from '@hl/shared';

/*
 * Cleans a spacing artifact some sources ship: a space before the apostrophe of a possessive or
 * contraction ("Allah ’s Decision"). It showed in titles and in search results. Only English
 * text is touched, only rows whose text changes are written, and nothing else in a row moves.
 * Importers run new text through the same function, so this is needed once per database.
 *
 * Idempotent: a second run changes nothing.
 */

// A cheap SQL prefilter; tidyApostrophes decides what actually changes.
const CANDIDATE = String.raw`[[:alpha:]] [’''](s|t|ll|re|ve|d|m)([^[:alpha:]]|$)`;

const TARGETS = [
  { table: 'books', column: 'title_en' },
  { table: 'volumes', column: 'title_en' },
  { table: 'sections', column: 'title_en' },
  { table: 'chapters', column: 'title_en' },
  { table: 'duas', column: 'title_en' },
  { table: 'translations', column: 'text', where: sql`lang = 'en'` },
] as const;

export async function tidyText(
  db: Db,
  opts: { log?: (m: string) => void } = {},
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const t of TARGETS) {
    const table = sql.identifier(t.table);
    const column = sql.identifier(t.column);
    const extra = 'where' in t ? sql` and ${t.where}` : sql``;
    const rows = (await db.execute(
      sql`select id::text as id, ${column} as text from ${table}
          where ${column} ~ ${CANDIDATE}${extra}`,
    )) as unknown as { id: string; text: string }[];
    const changed = rows
      .map((r) => ({ id: r.id, text: tidyApostrophes(r.text) }))
      .filter((r, i) => r.text !== rows[i]!.text);
    if (changed.length) {
      await db.execute(sql`
        update ${table} as t set ${column} = v.text, updated_at = now()
        from jsonb_to_recordset(${JSON.stringify(changed)}::jsonb) as v(id bigint, text text)
        where t.id = v.id`);
    }
    counts[`${t.table}.${t.column}`] = changed.length;
    opts.log?.(`[tidy-text] ${t.table}.${t.column}: ${changed.length} fixed`);
  }
  return counts;
}
