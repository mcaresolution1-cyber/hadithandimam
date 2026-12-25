import { z } from 'zod';
import { Citation, Grading, Ref, SourceCredit, Titles, Translation } from './common.js';

export const BookCategory = z.enum([
  'hadith',
  'quran_tafsir',
  'duas',
  'history',
  'fiqh',
  'akhlaq',
  'pdf',
  'aqaid',
  'rijal',
  'usul',
  'language',
]);
export const BookKind = z.enum(['structured', 'text', 'pdf']);

export const Author = z
  .object({ id: z.number().int(), name: Titles, deathYearAh: z.number().int().nullable() })
  .meta({ id: 'Author' });

export const BookSummary = z
  .object({
    id: z.number().int(),
    slug: z.string(),
    title: Titles,
    author: Author.nullable(),
    category: BookCategory,
    kind: BookKind,
    centuryAh: z.number().int().nullable(),
    coverUrl: z.string().nullable().describe('API path of the cover image (/v1/covers/…)'),
    volumeCount: z.number().int(),
    contentVersion: z.number().int(),
    source: SourceCredit,
  })
  .meta({ id: 'BookSummary' });

export const SectionInfo = z
  .object({
    id: z.number().int(),
    number: z.number().int(),
    title: Titles,
    chapterCount: z.number().int(),
    hadithCount: z.number().int(),
  })
  .meta({ id: 'SectionInfo' });

export const VolumeInfo = z
  .object({
    id: z.number().int(),
    number: z.number().int(),
    title: Titles,
    sections: z.array(SectionInfo),
    pageCount: z.number().int(),
  })
  .meta({ id: 'VolumeInfo' });

export const TranslatorCredit = z
  .object({ lang: z.string(), translator: z.string(), origin: z.string(), count: z.number().int() })
  .meta({ id: 'TranslatorCredit' });

export const BookDetail = BookSummary.extend({
  description: z.string().nullable(),
  license: z.string().nullable(),
  translators: z.array(TranslatorCredit),
  volumes: z.array(VolumeInfo),
  /** PDF copies of the book (readable ones only), each with how its text was obtained. */
  pdfs: z.array(
    z.object({
      id: z.number().int(),
      volume: z.number().int().nullable(),
      pages: z.number().int(),
      language: z.string().nullable(),
      edition: z.string().nullable(),
      /** "text-layer", "ocr-reviewed" (every OCR page reviewed) or "ocr-unreviewed". */
      text: z.enum(['text-layer', 'ocr-reviewed', 'ocr-unreviewed']),
    }),
  ),
}).meta({ id: 'BookDetail' });

export const BookContext = z
  .object({ id: z.number().int(), slug: z.string(), title: Titles, kind: BookKind })
  .meta({ id: 'BookContext' });

export const ChapterInfo = z
  .object({
    id: z.number().int(),
    number: z.number().int(),
    title: Titles,
    hadithCount: z.number().int(),
    firstPage: z.number().int().nullable(),
  })
  .meta({ id: 'ChapterInfo' });

export const VolumeDetail = z
  .object({
    id: z.number().int(),
    number: z.number().int(),
    title: Titles,
    book: BookContext,
    sections: z.array(
      z.object({
        id: z.number().int(),
        number: z.number().int(),
        title: Titles,
        chapters: z.array(ChapterInfo),
      }),
    ),
    pageCount: z.number().int(),
  })
  .meta({ id: 'VolumeDetail' });

export const HadithBrief = z
  .object({
    id: z.number().int(),
    number: z.number().int(),
    numberInBook: z.number().int().nullable(),
    isnadAr: z.string().nullable(),
    matnAr: z.string().nullable(),
    textAr: z.string(),
    translations: z.array(Translation),
    gradings: z.array(Grading),
  })
  .meta({ id: 'HadithBrief' });

export const ChapterLink = z
  .object({
    id: z.number().int(),
    title: Titles,
    path: z.object({
      volume: z.number().int(),
      section: z.number().int(),
      chapter: z.number().int(),
    }),
  })
  .meta({ id: 'ChapterLink' });

export const ChapterDetail = z
  .object({
    id: z.number().int(),
    number: z.number().int(),
    title: Titles,
    book: BookContext,
    volume: z.object({ id: z.number().int(), number: z.number().int() }),
    section: Ref,
    prev: ChapterLink.nullable(),
    next: ChapterLink.nullable(),
    hadith: z.array(HadithBrief),
    pages: z.object({ first: z.number().int(), last: z.number().int() }).nullable(),
  })
  .meta({ id: 'ChapterDetail' });

export const ChainLink = z
  .object({
    position: z.number().int(),
    rawNameAr: z.string(),
    narrator: z
      .object({ id: z.number().int(), nameAr: z.string(), nameEn: z.string().nullable() })
      .nullable(),
  })
  .meta({ id: 'ChainLink' });

export const HadithDetail = HadithBrief.extend({
  book: BookContext,
  volume: z.object({ id: z.number().int(), number: z.number().int() }),
  section: Ref,
  chapter: Ref,
  inChapter: z
    .object({ position: z.number().int(), count: z.number().int() })
    .optional()
    .describe('"Hadith 3 of 12": the place of this hadith in its chapter'),
  chain: z.array(ChainLink),
  chainSplit: z
    .enum(['heuristic', 'none', 'source'])
    .describe('How the isnad was separated from the matn'),
  footnotes: z.array(
    z.object({ marker: z.string(), text: z.string(), lang: z.string().optional() }),
  ),
  quranRefs: z.array(z.string()),
  sourceUrl: z.string().nullable(),
  source: SourceCredit,
  citation: Citation,
  prev: z.number().int().nullable(),
  next: z.number().int().nullable(),
  related: z.array(
    z.object({ id: z.number().int(), number: z.number().int(), excerptAr: z.string() }),
  ),
}).meta({ id: 'HadithDetail' });

export const NarratorDetail = z
  .object({
    id: z.number().int(),
    nameAr: z.string(),
    nameEn: z.string().nullable(),
    kunya: z.string().nullable(),
    laqab: z.string().nullable(),
    deathYearAh: z.number().int().nullable(),
    tabaqa: z.number().int().nullable(),
    bio: z.string().nullable(),
    opinions: z.array(
      z.object({ scholar: z.string(), verdict: z.string(), sourceRef: z.string().nullable() }),
    ),
    hadithCount: z.number().int(),
  })
  .meta({ id: 'NarratorDetail' });

export const BookPage = z
  .object({
    id: z.number().int(),
    book: BookContext,
    volume: z.object({ id: z.number().int(), number: z.number().int() }),
    pageNo: z.number().int(),
    pageCount: z.number().int(),
    textAr: z.string(),
    chapter: z.object({ id: z.number().int(), title: Titles }).nullable(),
    prev: z.number().int().nullable(),
    next: z.number().int().nullable(),
    source: SourceCredit,
    citation: Citation,
  })
  .meta({ id: 'BookPage' });

export const SourceInfo = SourceCredit.extend({
  permissionStatus: z.enum(['cleared', 'pending', 'denied']),
  commercialOk: z.boolean(),
  publishedBooks: z.number().int(),
  importedAt: z.string().nullable(),
}).meta({ id: 'SourceInfo' });
