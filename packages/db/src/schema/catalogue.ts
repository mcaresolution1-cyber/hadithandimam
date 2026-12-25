import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, text, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import {
  bookCategory,
  bookKind,
  contentId,
  contentRef,
  createdAt,
  publishStatus,
  updatedAt,
} from './_common.js';
import { authors, sources } from './sources.js';

export const books = pgTable(
  'books',
  {
    id: contentId(),
    slug: text().notNull(),
    titleAr: text(),
    titleEn: text(),
    titleUr: text(),
    authorId: contentRef().references(() => authors.id, { onDelete: 'set null' }),
    category: bookCategory().notNull(),
    kind: bookKind().notNull(),
    centuryAh: integer(),
    descriptionMd: text(),
    coverR2Key: text('cover_r2_key'),
    /** Where the cover image came from and who allowed its use (required with a cover). */
    coverPermission: text(),
    sourceId: contentRef().references(() => sources.id, { onDelete: 'restrict' }),
    license: text(),
    status: publishStatus().notNull().default('draft'),
    /** Bumped on every content change; offline packs are versioned by it. */
    contentVersion: integer().notNull().default(1),
    externalIds: jsonb().$type<Record<string, string | number>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('books_slug_uq').on(t.slug),
    index('books_author_idx').on(t.authorId),
    index('books_source_idx').on(t.sourceId),
    index('books_category_status_idx').on(t.category, t.status),
  ],
);

export const volumes = pgTable(
  'volumes',
  {
    id: contentId(),
    bookId: contentRef()
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    titleAr: text(),
    titleEn: text(),
    externalIds: jsonb().$type<Record<string, string | number>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('volumes_book_number_uq').on(t.bookId, t.number)],
);

/** Kitab. */
export const sections = pgTable(
  'sections',
  {
    id: contentId(),
    volumeId: contentRef()
      .notNull()
      .references(() => volumes.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    titleAr: text(),
    titleEn: text(),
    titleUr: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('sections_volume_number_uq').on(t.volumeId, t.number)],
);

/** Bab. */
export const chapters = pgTable(
  'chapters',
  {
    id: contentId(),
    sectionId: contentRef()
      .notNull()
      .references(() => sections.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    titleAr: text(),
    titleEn: text(),
    titleUr: text(),
    externalIds: jsonb().$type<Record<string, string | number>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('chapters_section_number_uq').on(t.sectionId, t.number)],
);

export interface Footnote {
  marker: string;
  text: string;
  lang?: string;
}

export const hadith = pgTable(
  'hadith',
  {
    id: contentId(),
    chapterId: contentRef()
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    /** Position inside the chapter. */
    number: integer().notNull(),
    /** Running number across the whole book, when the edition has one. */
    numberInBook: integer(),
    isnadAr: text(),
    matnAr: text(),
    textArFull: text().notNull(),
    /** Normalised (no harakat, unified letters) for search; never displayed. */
    textArNorm: text().notNull(),
    footnotes: jsonb().$type<Footnote[]>().notNull().default([]),
    quranRefs: jsonb().$type<string[]>().notNull().default([]),
    sourceRef: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    externalIds: jsonb().$type<Record<string, string | number>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('hadith_chapter_number_uq').on(t.chapterId, t.number),
    index('hadith_text_ar_norm_trgm_idx').using('gin', sql`${t.textArNorm} gin_trgm_ops`),
    index('hadith_external_ids_idx').using('gin', t.externalIds),
  ],
);

/** Pages of text books (e.g. Ciyoku/BooksCollection), for page-exact citations. */
export const bookPages = pgTable(
  'book_pages',
  {
    id: contentId(),
    bookId: contentRef()
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    volumeId: contentRef().references(() => volumes.id, { onDelete: 'cascade' }),
    chapterId: contentRef().references(() => chapters.id, { onDelete: 'set null' }),
    pageNo: integer().notNull(),
    textAr: text().notNull(),
    textArNorm: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('book_pages_book_volume_page_uq').on(t.bookId, t.volumeId, t.pageNo).nullsNotDistinct(),
    index('book_pages_volume_idx').on(t.volumeId),
    index('book_pages_chapter_idx').on(t.chapterId),
    index('book_pages_text_ar_norm_trgm_idx').using('gin', sql`${t.textArNorm} gin_trgm_ops`),
  ],
);
