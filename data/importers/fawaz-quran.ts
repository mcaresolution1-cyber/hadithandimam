import { schema, sql, type Db } from '@hl/db';
import { bump, runJob } from './lib/job.js';
import { combinedChecksum, fetchRaw, type FetchOptions } from './lib/raw.js';
import { inChunks } from './lib/text.js';

const SOURCE = 'fawaz-quran-api';
const CDN = process.env.FAWAZ_QURAN_CDN ?? 'https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1';

/**
 * Default editions. Translation copyright stays with each translator; the translator name is
 * stored on every row and shown with the text.
 */
export const DEFAULT_EDITIONS: { edition: string; lang: string; translator: string }[] = [
  { edition: 'urd-syedzeeshanhaid', lang: 'ur', translator: 'Syed Zeeshan Haider Jawadi' },
  { edition: 'urd-muhammadhussain', lang: 'ur', translator: 'Muhammad Hussain Najafi' },
  { edition: 'urd-ahmedali', lang: 'ur', translator: 'Ahmed Ali' },
  { edition: 'eng-aliquliqarai', lang: 'en', translator: 'Ali Quli Qarai' },
  { edition: 'eng-muhammadsarwar', lang: 'en', translator: 'Muhammad Sarwar' },
];
/** Indo-Pak script Arabic, stored in ayahs.text_indopak. */
export const INDOPAK_EDITION = 'ara-quranindopak';

export interface FawazEdition {
  quran: { chapter: number; verse: number; text: string }[];
}

async function ayahIds(db: Db, minimum: number): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: schema.ayahs.id, key: schema.ayahs.verseKey })
    .from(schema.ayahs);
  if (rows.length < minimum)
    throw new Error(`Found ${rows.length} ayahs; run \`pnpm run import tanzil\` first.`);
  return new Map(rows.map((r) => [r.key, r.id]));
}

export async function importFawazData(
  db: Db,
  stats: Record<string, number>,
  input: {
    indopak?: FawazEdition;
    translations: { lang: string; translator: string; data: FawazEdition }[];
  },
  /** Ayahs that must already exist (all 6,236 by default; tests import a few surahs). */
  minAyahs = 6236,
) {
  const [source] = await db
    .select()
    .from(schema.sources)
    .where(sql`key = ${SOURCE}`);
  const ids = await ayahIds(db, minAyahs);

  if (input.indopak) {
    const values = input.indopak.quran
      .map((v) => ({ id: ids.get(`${v.chapter}:${v.verse}`), text: v.text }))
      .filter((v): v is { id: number; text: string } => v.id !== undefined);
    await inChunks(values, 1000, async (chunk) => {
      const payload = JSON.stringify(chunk);
      await db.execute(sql`
        update ayahs a set text_indopak = v.text
        from jsonb_to_recordset(${payload}::jsonb) as v(id bigint, text text)
        where a.id = v.id`);
    });
    bump(stats, 'indopak', values.length);
  }

  for (const t of input.translations) {
    const rows = t.data.quran
      .filter((v) => ids.has(`${v.chapter}:${v.verse}`) && v.text.trim())
      .map((v) => ({
        entityType: 'ayah' as const,
        entityId: ids.get(`${v.chapter}:${v.verse}`)!,
        lang: t.lang,
        text: v.text.trim(),
        translator: t.translator,
        origin: 'published' as const,
        reviewStatus: 'approved' as const,
        sourceId: source!.id,
      }));
    await inChunks(rows, 1000, async (chunk) => {
      await db
        .insert(schema.translations)
        .values(chunk)
        .onConflictDoUpdate({
          target: [
            schema.translations.entityType,
            schema.translations.entityId,
            schema.translations.lang,
            schema.translations.translator,
            schema.translations.origin,
          ],
          set: { text: sql`excluded.text` },
        });
    });
    bump(stats, `translations_${t.lang}`, rows.length);
  }
}

export async function importFawazQuran(
  db: Db,
  opts: FetchOptions & { editions?: string[]; quiet?: boolean; minAyahs?: number } = {},
) {
  return runJob(
    db,
    {
      sourceKey: SOURCE,
      kind: 'fawaz-quran',
      params: { editions: opts.editions },
      quiet: opts.quiet,
    },
    async (ctx) => {
      const chosen = opts.editions?.length
        ? DEFAULT_EDITIONS.filter((e) => opts.editions!.includes(e.edition))
        : DEFAULT_EDITIONS;
      const sums: string[] = [];
      const get = async (edition: string) => {
        const r = await fetchRaw(
          SOURCE,
          `${edition}.json`,
          `${CDN}/editions/${edition}.min.json`,
          opts,
        );
        sums.push(r.sha256);
        return JSON.parse(r.body.toString('utf8')) as FawazEdition;
      };
      const indopak = await get(INDOPAK_EDITION);
      const translations = [];
      for (const e of chosen)
        translations.push({ lang: e.lang, translator: e.translator, data: await get(e.edition) });
      await importFawazData(db, ctx.stats, { indopak, translations }, opts.minAyahs);
      ctx.log(`done: ${JSON.stringify(ctx.stats)}`);
      return { checksum: combinedChecksum(sums) };
    },
  );
}
