import { index, integer, pgTable, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { contentId, contentRef, createdAt, gradeCode, updatedAt } from './_common.js';
import { hadith } from './catalogue.js';

export const graders = pgTable(
  'graders',
  {
    id: contentId(),
    nameAr: text(),
    nameEn: text().notNull(),
    workTitle: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('graders_name_en_uq').on(t.nameEn)],
);

export const gradings = pgTable(
  'gradings',
  {
    id: contentId(),
    hadithId: contentRef()
      .notNull()
      .references(() => hadith.id, { onDelete: 'cascade' }),
    graderId: contentRef()
      .notNull()
      .references(() => graders.id, { onDelete: 'restrict' }),
    gradeAr: text(),
    gradeEn: text(),
    /** Null when the grade does not map cleanly onto the standard codes. */
    gradeCode: gradeCode(),
    reference: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('gradings_hadith_grader_uq').on(t.hadithId, t.graderId),
    index('gradings_grader_idx').on(t.graderId),
    index('gradings_code_idx').on(t.gradeCode),
  ],
);

export const narrators = pgTable(
  'narrators',
  {
    id: contentId(),
    nameAr: text().notNull(),
    nameEn: text(),
    kunya: text(),
    laqab: text(),
    deathYearAh: integer(),
    tabaqa: integer(),
    bioMd: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('narrators_name_ar_idx').on(t.nameAr)],
);

export const narratorOpinions = pgTable(
  'narrator_opinions',
  {
    id: contentId(),
    narratorId: contentRef()
      .notNull()
      .references(() => narrators.id, { onDelete: 'cascade' }),
    scholar: text().notNull(),
    verdict: text().notNull(),
    sourceRef: text(),
    createdAt: createdAt(),
  },
  (t) => [index('narrator_opinions_narrator_idx').on(t.narratorId)],
);

/** The chain of a hadith, in order. narrator_id is null until the raw name is resolved. */
export const isnadLinks = pgTable(
  'isnad_links',
  {
    hadithId: contentRef()
      .notNull()
      .references(() => hadith.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    narratorId: contentRef().references(() => narrators.id, { onDelete: 'set null' }),
    rawNameAr: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.hadithId, t.position] }),
    index('isnad_links_narrator_idx').on(t.narratorId),
  ],
);
