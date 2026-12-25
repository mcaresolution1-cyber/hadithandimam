import { index, integer, jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { contentId, contentRef, createdAt, duaCategory, updatedAt } from './_common.js';
import { sources } from './sources.js';

export const surahs = pgTable(
  'surahs',
  {
    id: contentId(),
    number: integer().notNull(),
    nameAr: text().notNull(),
    nameEn: text(),
    nameUr: text(),
    revelationPlace: text(),
    ayahCount: integer().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('surahs_number_uq').on(t.number)],
);

export const ayahs = pgTable(
  'ayahs',
  {
    id: contentId(),
    surahId: contentRef()
      .notNull()
      .references(() => surahs.id, { onDelete: 'cascade' }),
    ayahNo: integer().notNull(),
    /** "2:255" */
    verseKey: text().notNull(),
    textUthmani: text().notNull(),
    textSimple: text(),
    textIndopak: text(),
    textNorm: text().notNull(),
    sourceId: contentRef().references(() => sources.id, { onDelete: 'restrict' }),
    externalIds: jsonb().$type<Record<string, string | number>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('ayahs_surah_ayah_uq').on(t.surahId, t.ayahNo),
    uniqueIndex('ayahs_verse_key_uq').on(t.verseKey),
    index('ayahs_source_idx').on(t.sourceId),
  ],
);

export const ayahWords = pgTable(
  'ayah_words',
  {
    id: contentId(),
    ayahId: contentRef()
      .notNull()
      .references(() => ayahs.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    textAr: text().notNull(),
    transliteration: text(),
    translationEn: text(),
    translationUr: text(),
    root: text(),
    lemma: text(),
    morphology: text(),
  },
  (t) => [
    uniqueIndex('ayah_words_ayah_position_uq').on(t.ayahId, t.position),
    index('ayah_words_root_idx').on(t.root),
  ],
);

export interface DuaSegment {
  ar: string;
  /** Optional transliteration of this segment. */
  translit?: string;
  /** Free-form note such as "repeat 3 times". */
  note?: string;
}

export const duas = pgTable(
  'duas',
  {
    id: contentId(),
    slug: text().notNull(),
    titleAr: text(),
    titleEn: text(),
    titleUr: text(),
    category: duaCategory().notNull(),
    sourceId: contentRef().references(() => sources.id, { onDelete: 'restrict' }),
    segments: jsonb().$type<DuaSegment[]>().notNull().default([]),
    externalIds: jsonb().$type<Record<string, string | number>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('duas_slug_uq').on(t.slug), index('duas_source_idx').on(t.sourceId)],
);
