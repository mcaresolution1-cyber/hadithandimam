import { bigint, customType, pgEnum, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Content tables use bigint identity keys (short, URL-friendly: /hadith/12345). */
export const contentId = () => bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity();
/** Foreign key column to a content table. */
export const contentRef = () => bigint({ mode: 'number' });
/** People and their private data use UUIDs (not guessable). */
export const userId = () => uuid().primaryKey().defaultRandom();

export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
export const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/**
 * Embedding dimension. Must match the embedding model (768 for Gemini Embedding / BGE-M3 base).
 * Changing it needs a new migration that recreates chunks.embedding and its HNSW index.
 */
export const EMBEDDING_DIM = Number(process.env.EMBEDDING_DIM ?? 768);

// ---- Enums shared across tables ----
export const permissionStatus = pgEnum('permission_status', ['cleared', 'pending', 'denied']);
export const bookCategory = pgEnum('book_category', [
  'hadith',
  'quran_tafsir',
  'duas',
  'history',
  'fiqh',
  'akhlaq',
  'pdf',
  // Added in migration 0003 for imported text books.
  'aqaid',
  'rijal',
  'usul',
  'language',
]);
export const bookKind = pgEnum('book_kind', ['structured', 'text', 'pdf']);
export const publishStatus = pgEnum('publish_status', ['draft', 'review', 'published']);
export const entityType = pgEnum('entity_type', [
  'book',
  'volume',
  'section',
  'chapter',
  'hadith',
  'book_page',
  'pdf_page',
  'ayah',
  'surah',
  'dua',
  'narrator',
]);
export const translationOrigin = pgEnum('translation_origin', [
  'published',
  'machine',
  'community',
]);
export const reviewStatus = pgEnum('review_status', ['pending', 'approved', 'rejected']);
export const gradeCode = pgEnum('grade_code', [
  'sahih',
  'muwaththaq',
  'hasan',
  'daif',
  'majhul',
  'mursal',
]);
export const ingestStatus = pgEnum('ingest_status', [
  'queued',
  'extracting',
  'ocr',
  'review',
  'indexed',
  'failed',
]);
export const audioKind = pgEnum('audio_kind', ['human', 'tts']);
export const duaCategory = pgEnum('dua_category', ['dua', 'ziyarat']);
export const userRole = pgEnum('user_role', ['reader', 'contributor', 'reviewer', 'admin']);
export const tokenType = pgEnum('token_type', ['email_verify', 'password_reset', 'otp']);
export const submissionKind = pgEnum('submission_kind', [
  'correction',
  'translation',
  'book',
  'pdf',
]);
export const jobStatus = pgEnum('job_status', ['queued', 'running', 'succeeded', 'failed']);
