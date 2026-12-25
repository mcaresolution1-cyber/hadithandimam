import { costUsd, type AiProvider } from '@hl/ai';
import { sql, type Db } from '@hl/db';

const URDU_ONLY = /^[\u0600-\u06FF\s؛;،,()-]+$/;

/**
 * Urdu glosses for dictionary lemmas, machine-translated from the CAMeL English gloss with the
 * Arabic lemma for context, most-used words first. No source has Urdu glosses, so nothing is
 * stored without a real model: the dev fallback is refused (a placeholder must never read as a
 * meaning). Each row records the model in gloss_ur_model, and the word page labels it.
 */
export async function glossUrdu(
  db: Db,
  ai: AiProvider,
  opts: { limit?: number; batchSize?: number; maxUsd?: number; log?: (m: string) => void } = {},
): Promise<{ written: number; skipped: number; usd: number }> {
  if (ai.kind !== 'gemini') throw new Error('Urdu glosses need GEMINI_API_KEY (no placeholders).');
  const log = opts.log ?? (() => {});
  const size = opts.batchSize ?? 60;
  const limit = opts.limit ?? 5000;
  const maxUsd = opts.maxUsd ?? 1;
  let written = 0;
  let skipped = 0;
  let usd = 0;
  const failed = new Set<number>();
  while (written + skipped < limit && usd < maxUsd) {
    const batch = (await db.execute(
      sql`select id, lemma, pos, gloss_en from dictionary_entries
          where lexicon = 'camel' and gloss_ur is null and gloss_en is not null
            and pos not in ('noun_prop', 'punc', 'digit', 'foreign')
            ${failed.size ? sql`and id not in ${[...failed]}` : sql``}
          order by freq desc, id limit ${Math.min(size, limit - written - skipped)}`,
    )) as unknown as { id: number; lemma: string; pos: string | null; gloss_en: string }[];
    if (!batch.length) break;
    const res = await ai.generate({
      system:
        'You translate Arabic dictionary glosses into Urdu for readers of hadith. For each item, ' +
        'give a short Urdu gloss (one to four words per sense, senses separated by "؛", Urdu ' +
        'script only) matching the English senses given; do not add senses. Use the words Urdu ' +
        'readers know for Islamic terms (صلاة → نماز، صوم → روزہ). ' +
        'Return JSON: [{"id": number, "ur": string}].',
      prompt: JSON.stringify(
        batch.map((r) => ({ id: Number(r.id), ar: r.lemma, pos: r.pos, en: r.gloss_en })),
      ),
      json: true,
      temperature: 0.2,
    });
    usd += costUsd(res.model, res.usage);
    let out: { id: number; ur: string }[] = [];
    try {
      const parsed: unknown = JSON.parse(res.text);
      if (Array.isArray(parsed)) out = parsed as { id: number; ur: string }[];
    } catch {
      out = [];
    }
    const ids = new Set(batch.map((r) => Number(r.id)));
    const good = out
      .filter((o) => ids.has(Number(o.id)) && typeof o.ur === 'string')
      .map((o) => ({ id: Number(o.id), ur: o.ur.trim() }))
      .filter((o) => o.ur && o.ur.length <= 80 && URDU_ONLY.test(o.ur));
    if (good.length)
      await db.execute(
        sql`update dictionary_entries d set gloss_ur = v.ur, gloss_ur_model = ${res.model}
            from jsonb_to_recordset(${JSON.stringify(good)}::jsonb) as v(id bigint, ur text)
            where d.id = v.id and d.gloss_ur is null`,
      );
    const done = new Set(good.map((g) => g.id));
    for (const id of ids) if (!done.has(id)) failed.add(id);
    written += good.length;
    skipped += ids.size - good.length;
    log(`[gloss-ur] ${written} written, ${skipped} skipped, $${usd.toFixed(4)}`);
  }
  return { written, skipped, usd };
}
