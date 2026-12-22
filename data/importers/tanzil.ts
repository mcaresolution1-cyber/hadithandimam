import { schema, sql, type Db } from '@hl/db';
import { normalizeArabic } from '@hl/shared';
import { bump, runJob } from './lib/job.js';
import { combinedChecksum, fetchRaw, type FetchOptions } from './lib/raw.js';

const SOURCE = 'tanzil';
const BASE = process.env.TANZIL_BASE ?? 'https://tanzil.net';

/** Tanzil text downloads. The licence requires verbatim copies, so text is stored unchanged. */
export const TANZIL_URLS = {
  uthmani: `${BASE}/pub/download/index.php?marks=true&sajdah=true&rub=false&tatweel=true&quranType=uthmani&outType=txt-2&agree=true`,
  simple: `${BASE}/pub/download/index.php?marks=true&sajdah=true&rub=false&tatweel=true&quranType=simple&outType=txt-2&agree=true`,
  metadata: `${BASE}/res/text/metadata/quran-data.xml`,
};

export interface SurahMeta {
  number: number;
  ayas: number;
  nameAr: string;
  nameTranslit: string;
  nameMeaningEn: string;
  type: string;
}

/** Parses "sura|aya|text" lines; skips the copyright block and blank lines. */
export function parseTanzilText(txt: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of txt.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const m = /^(\d+)\|(\d+)\|(.*)$/.exec(line.replace(/\r$/, ''));
    if (m) out.set(`${m[1]}:${m[2]}`, m[3]!);
  }
  return out;
}

export function parseSurahMeta(xml: string): SurahMeta[] {
  const attrs = (tag: string) =>
    Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])) as Record<
      string,
      string
    >;
  return [...xml.matchAll(/<sura\s[^>]*\/>/g)].map((m) => {
    const a = attrs(m[0]);
    return {
      number: Number(a.index),
      ayas: Number(a.ayas),
      nameAr: a.name!,
      nameTranslit: a.tname!,
      nameMeaningEn: a.ename!,
      type: a.type!,
    };
  });
}

export async function importTanzilData(
  db: Db,
  stats: Record<string, number>,
  input: { uthmani: string; simple: string; metadataXml: string },
) {
  const [source] = await db
    .select()
    .from(schema.sources)
    .where(sql`key = ${SOURCE}`);
  const uthmani = parseTanzilText(input.uthmani);
  const simple = parseTanzilText(input.simple);
  const surahs = parseSurahMeta(input.metadataXml);
  if (!surahs.length) throw new Error('Tanzil metadata has no surahs');

  for (const s of surahs) {
    const [row] = await db
      .insert(schema.surahs)
      .values({
        number: s.number,
        nameAr: s.nameAr,
        nameEn: s.nameTranslit,
        revelationPlace: s.type,
        ayahCount: s.ayas,
      })
      .onConflictDoUpdate({
        target: schema.surahs.number,
        set: {
          nameAr: s.nameAr,
          nameEn: s.nameTranslit,
          revelationPlace: s.type,
          ayahCount: s.ayas,
        },
      })
      .returning({ id: schema.surahs.id });
    bump(stats, 'surahs');

    const ayahs = [];
    for (let a = 1; a <= s.ayas; a++) {
      const key = `${s.number}:${a}`;
      const text = uthmani.get(key);
      if (!text) throw new Error(`Tanzil text is missing ${key}`);
      const simpleText = simple.get(key) ?? null;
      ayahs.push({
        surahId: row!.id,
        ayahNo: a,
        verseKey: key,
        textUthmani: text,
        textSimple: simpleText,
        textNorm: normalizeArabic(simpleText ?? text),
        sourceId: source!.id,
        externalIds: { tanzil: key, sajdahMarked: text.includes('۩') ? 1 : 0 },
      });
    }
    await db
      .insert(schema.ayahs)
      .values(ayahs)
      .onConflictDoUpdate({
        target: [schema.ayahs.surahId, schema.ayahs.ayahNo],
        set: {
          textUthmani: sql`excluded.text_uthmani`,
          textSimple: sql`excluded.text_simple`,
          textNorm: sql`excluded.text_norm`,
          sourceId: sql`excluded.source_id`,
        },
      });
    bump(stats, 'ayahs', ayahs.length);
  }
}

export async function importTanzil(db: Db, opts: FetchOptions & { quiet?: boolean } = {}) {
  return runJob(db, { sourceKey: SOURCE, kind: 'tanzil', quiet: opts.quiet }, async (ctx) => {
    const u = await fetchRaw(SOURCE, 'quran-uthmani.txt', TANZIL_URLS.uthmani, opts);
    const s = await fetchRaw(SOURCE, 'quran-simple.txt', TANZIL_URLS.simple, opts);
    const m = await fetchRaw(SOURCE, 'quran-data.xml', TANZIL_URLS.metadata, opts);
    await importTanzilData(db, ctx.stats, {
      uthmani: u.body.toString('utf8'),
      simple: s.body.toString('utf8'),
      metadataXml: m.body.toString('utf8'),
    });
    ctx.log(`done: ${JSON.stringify(ctx.stats)}`);
    return { checksum: combinedChecksum([u.sha256, s.sha256, m.sha256]) };
  });
}
