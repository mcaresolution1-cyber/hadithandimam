import { sql, type Db } from '@hl/db';
import { transliterate } from '@hl/shared';

/**
 * Latin transliterations for the CAMeL lemmas (dictionary_entries.translit), so the dictionary
 * finds "ilm", "kitaab" or "tawheed". Derived from the vowelled lemma, deterministic; a re-run
 * only writes rows whose form changed. Run after `import dictionary`, then reindex search.
 */
export async function fillTranslit(
  db: Db,
  opts: { log?: (m: string) => void } = {},
): Promise<{ checked: number; written: number }> {
  const log = opts.log ?? (() => {});
  let after = 0;
  let checked = 0;
  let written = 0;
  for (;;) {
    const batch = (await db.execute(
      sql`select id, lemma, translit from dictionary_entries
          where lexicon = 'camel' and id > ${after} order by id limit 2000`,
    )) as unknown as { id: number; lemma: string; translit: string | null }[];
    if (!batch.length) break;
    after = Number(batch.at(-1)!.id);
    checked += batch.length;
    const changed = batch
      .map((r) => ({
        id: Number(r.id),
        t: transliterate(r.lemma).join(' ') || null,
        old: r.translit,
      }))
      .filter((r) => r.t !== r.old);
    if (changed.length) {
      await db.execute(
        sql`update dictionary_entries d set translit = v.t
            from jsonb_to_recordset(${JSON.stringify(changed.map(({ id, t }) => ({ id, t })))}::jsonb)
              as v(id bigint, t text)
            where d.id = v.id`,
      );
      written += changed.length;
    }
  }
  log(`[dictionary-translit] ${checked} lemmas, ${written} written`);
  return { checked, written };
}
