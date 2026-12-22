import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  timestamp,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import {
  EMBEDDING_DIM,
  contentId,
  contentRef,
  createdAt,
  entityType,
  ingestStatus,
  reviewStatus,
  tsvector,
  updatedAt,
} from './_common.js';
import { books, volumes } from './catalogue.js';
import { users } from './auth.js';

export const pdfFiles = pgTable(
  'pdf_files',
  {
    id: contentId(),
    bookId: contentRef()
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    volumeId: contentRef().references(() => volumes.id, { onDelete: 'set null' }),
    r2Key: text().notNull(),
    pages: integer(),
    hasTextLayer: boolean(),
    language: text(),
    license: text(),
    edition: text(),
    publisher: text(),
    translator: text(),
    checksum: text(),
    uploadedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ingestStatus: ingestStatus().notNull().default('queued'),
    ingestError: text(),
    /** Ingestion monitor: what each run did, newest last (capped by the pipeline). */
    ingestLog: jsonb().$type<{ at: string; msg: string }[]>().notNull().default([]),
    ingestedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('pdf_files_book_idx').on(t.bookId),
    index('pdf_files_volume_idx').on(t.volumeId),
    index('pdf_files_uploaded_by_idx').on(t.uploadedBy),
    index('pdf_files_ingest_status_idx').on(t.ingestStatus),
  ],
);

export const pdfPages = pgTable(
  'pdf_pages',
  {
    id: contentId(),
    pdfId: contentRef()
      .notNull()
      .references(() => pdfFiles.id, { onDelete: 'cascade' }),
    pageNo: integer().notNull(),
    imageR2Key: text('image_r2_key'),
    thumbR2Key: text('thumb_r2_key'),
    ocrText: text(),
    ocrTextNorm: text(),
    /** Engine name, or "text-layer" for born-digital pages. */
    ocrEngine: text(),
    /** Mean confidence 0..1; per-line detail in ocr_lines. */
    ocrConfidence: real(),
    ocrLines: jsonb().$type<{ text: string; confidence: number }[]>(),
    reviewStatus: reviewStatus().notNull().default('pending'),
    /** Set when a reviewer saves the page; re-ingestion never overwrites reviewed text. */
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('pdf_pages_pdf_page_uq').on(t.pdfId, t.pageNo),
    index('pdf_pages_text_norm_trgm_idx').using('gin', sql`${t.ocrTextNorm} gin_trgm_ops`),
    index('pdf_pages_review_idx').on(t.reviewStatus),
    index('pdf_pages_reviewed_by_idx').on(t.reviewedBy),
  ],
);

export interface ChunkCitation {
  book: string;
  bookSlug?: string;
  volume?: number;
  section?: string;
  chapter?: string;
  page?: number;
  hadithNo?: number;
  url?: string;
}

/** Retrieval units for Ask: one hadith, PDF page, book page, ayah or dua segment. */
export const chunks = pgTable(
  'chunks',
  {
    id: contentId(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    lang: text().notNull(),
    content: text().notNull(),
    citation: jsonb().$type<ChunkCitation>().notNull(),
    embedding: vector({ dimensions: EMBEDDING_DIM }),
    embeddingModel: text(),
    tsv: tsvector().generatedAlwaysAs(sql`to_tsvector('simple', content)`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('chunks_entity_lang_uq').on(t.entityType, t.entityId, t.lang),
    index('chunks_tsv_idx').using('gin', t.tsv),
    index('chunks_embedding_hnsw_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
  ],
);
