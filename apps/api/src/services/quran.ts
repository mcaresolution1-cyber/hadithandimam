import { sql, type Db } from '@hl/db';
import { one, rows } from '../lib/db.js';
import { translationsFor } from '../lib/translations.js';

export type Script = 'uthmani' | 'indopak' | 'simple';

interface SurahRow {
  id: number;
  number: number;
  name_ar: string;
  name_en: string | null;
  name_ur: string | null;
  revelation_place: string | null;
  ayah_count: number;
}
const toSurah = (s: SurahRow) => ({
  number: s.number,
  name: { ar: s.name_ar, en: s.name_en, ur: s.name_ur },
  revelationPlace: s.revelation_place,
  ayahCount: s.ayah_count,
});

export async function listSurahs(db: Db) {
  return (await rows<SurahRow>(db, sql`select * from surahs order by number`)).map(toSurah);
}

interface AyahRow {
  id: number;
  verse_key: string;
  ayah_no: number;
  surah: number;
  text_uthmani: string;
  text_simple: string | null;
  text_indopak: string | null;
}

export interface AyahOptions {
  langs: string[] | null;
  translators: string[] | null;
  script: Script;
  words: boolean;
}

async function buildAyahs(db: Db, list: AyahRow[], o: AyahOptions) {
  const ids = list.map((a) => Number(a.id));
  const wantTranslations = o.langs !== null || o.translators !== null;
  const tr = wantTranslations
    ? await translationsFor(db, 'ayah', ids, o.langs, o.translators)
    : new Map();
  const words = new Map<number, unknown[]>();
  if (o.words && ids.length) {
    const w = await rows<Record<string, unknown>>(
      db,
      sql`select ayah_id, position, text_ar, transliteration, translation_en, translation_ur, root, lemma
          from ayah_words where ayah_id in ${ids} order by ayah_id, position`,
    );
    for (const r of w) {
      const id = Number(r.ayah_id);
      if (!words.has(id)) words.set(id, []);
      words.get(id)!.push({
        position: r.position,
        textAr: r.text_ar,
        transliteration: r.transliteration ?? null,
        translationEn: r.translation_en ?? null,
        translationUr: r.translation_ur ?? null,
        root: r.root ?? null,
        lemma: r.lemma ?? null,
      });
    }
  }
  return list.map((a) => {
    const text =
      o.script === 'indopak'
        ? (a.text_indopak ?? a.text_uthmani)
        : o.script === 'simple'
          ? (a.text_simple ?? a.text_uthmani)
          : a.text_uthmani;
    return {
      id: Number(a.id),
      verseKey: a.verse_key,
      surah: a.surah,
      ayahNo: a.ayah_no,
      text,
      script: o.script,
      translations: tr.get(Number(a.id)) ?? [],
      ...(o.words ? { words: (words.get(Number(a.id)) ?? []) as never[] } : {}),
    };
  });
}

const ayahSelect = sql`select a.id, a.verse_key, a.ayah_no, s.number as surah, a.text_uthmani, a.text_simple, a.text_indopak
  from ayahs a join surahs s on s.id = a.surah_id`;

export async function getSurah(db: Db, n: number, o: AyahOptions) {
  const s = await one<SurahRow>(db, sql`select * from surahs where number = ${n}`);
  if (!s) return null;
  const list = await rows<AyahRow>(
    db,
    sql`${ayahSelect} where a.surah_id = ${s.id} order by a.ayah_no`,
  );
  const src = await one<{ name: string; attribution_text: string | null; url: string | null }>(
    db,
    sql`select name, attribution_text, url from sources where key = 'tanzil'`,
  );
  const w = await one<{ any: boolean }>(
    db,
    sql`select exists (select 1 from ayah_words w join ayahs a on a.id = w.ayah_id
          where a.surah_id = ${s.id}) as any`,
  );
  return {
    ...toSurah(s),
    wordsAvailable: !!w?.any,
    ayahs: await buildAyahs(db, list, o),
    source: {
      name: src?.name ?? 'Tanzil',
      attribution: src?.attribution_text ?? null,
      url: src?.url ?? null,
    },
  };
}

export async function getAyah(db: Db, verseKey: string, o: AyahOptions) {
  const a = await one<AyahRow>(db, sql`${ayahSelect} where a.verse_key = ${verseKey}`);
  if (!a) return null;
  return (await buildAyahs(db, [a], o))[0]!;
}

export async function quranTranslations(db: Db) {
  const r = await rows<{ lang: string; translator: string; n: number }>(
    db,
    sql`select lang, translator, count(*)::int as n from translations
        where entity_type = 'ayah' and review_status <> 'rejected' group by 1, 2 order by 1, 2`,
  );
  return r.map((x) => ({ lang: x.lang, translator: x.translator, ayahCount: x.n }));
}

// ---------------------------------------------------------------- duas

export async function listDuas(db: Db, category?: 'dua' | 'ziyarat') {
  const r = await rows<Record<string, unknown>>(
    db,
    sql`select d.slug, d.title_ar, d.title_en, d.title_ur, d.category from duas d
        join sources s on s.id = d.source_id
        where s.permission_status = 'cleared' ${category ? sql`and d.category = ${category}` : sql``}
        order by d.title_en nulls last, d.slug`,
  );
  return r.map((d) => ({
    slug: d.slug as string,
    title: {
      ar: (d.title_ar as string) ?? null,
      en: (d.title_en as string) ?? null,
      ur: (d.title_ur as string) ?? null,
    },
    category: d.category as 'dua' | 'ziyarat',
  }));
}

export async function getDua(db: Db, slug: string, langs: string[] | null) {
  const d = await one<Record<string, unknown>>(
    db,
    sql`select d.* from duas d join sources s on s.id = d.source_id
        where d.slug = ${slug} and s.permission_status = 'cleared'`,
  );
  if (!d) return null;
  const tr = await translationsFor(db, 'dua', [Number(d.id)], langs);
  return {
    slug: d.slug as string,
    title: {
      ar: (d.title_ar as string) ?? null,
      en: (d.title_en as string) ?? null,
      ur: (d.title_ur as string) ?? null,
    },
    category: d.category as 'dua' | 'ziyarat',
    segments: (d.segments as never[]) ?? [],
    translations: tr.get(Number(d.id)) ?? [],
  };
}
