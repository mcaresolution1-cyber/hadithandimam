import { z } from 'zod';
import { SourceCredit, Titles, Translation } from './common.js';

export const Surah = z
  .object({
    number: z.number().int(),
    name: Titles,
    revelationPlace: z.string().nullable(),
    ayahCount: z.number().int(),
  })
  .meta({ id: 'Surah' });

export const AyahWord = z
  .object({
    position: z.number().int(),
    textAr: z.string(),
    transliteration: z.string().nullable(),
    translationEn: z.string().nullable(),
    translationUr: z.string().nullable(),
    root: z.string().nullable(),
    lemma: z.string().nullable(),
  })
  .meta({ id: 'AyahWord' });

export const Ayah = z
  .object({
    id: z.number().int(),
    verseKey: z.string(),
    surah: z.number().int(),
    ayahNo: z.number().int(),
    text: z.string().describe('Arabic in the requested script'),
    script: z.enum(['uthmani', 'indopak', 'simple']),
    translations: z.array(Translation),
    words: z.array(AyahWord).optional(),
  })
  .meta({ id: 'Ayah' });

export const SurahDetail = Surah.extend({
  wordsAvailable: z
    .boolean()
    .describe('Whether word-by-word data is imported for this surah (offer the view only then)'),
  ayahs: z.array(Ayah),
  source: z.object({
    name: z.string(),
    attribution: z.string().nullable(),
    url: z.string().nullable(),
  }),
}).meta({ id: 'SurahDetail' });

export const QuranTranslationInfo = z
  .object({ lang: z.string(), translator: z.string(), ayahCount: z.number().int() })
  .meta({ id: 'QuranTranslationInfo' });

export const DuaSummary = z
  .object({ slug: z.string(), title: Titles, category: z.enum(['dua', 'ziyarat']) })
  .meta({ id: 'DuaSummary' });

export const DuaDetail = DuaSummary.extend({
  id: z.number().int().describe('For audio: /v1/audio/dua/{id}'),
  segments: z.array(
    z.object({ ar: z.string(), translit: z.string().optional(), note: z.string().optional() }),
  ),
  translations: z.array(Translation),
  source: SourceCredit.nullable()
    .optional()
    .describe('Where the text comes from, with its licence and attribution'),
  book: z
    .object({
      slug: z.string(),
      title: Titles,
      volume: z.number().int().nullable(),
      page: z.number().int().nullable(),
    })
    .nullable()
    .optional()
    .describe('The library book the text is taken from, and the page it starts on'),
}).meta({ id: 'DuaDetail' });
