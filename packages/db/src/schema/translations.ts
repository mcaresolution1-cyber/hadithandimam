import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import {
  contentId,
  contentRef,
  createdAt,
  entityType,
  reviewStatus,
  translationOrigin,
  updatedAt,
} from './_common.js';
import { sources } from './sources.js';
import { users } from './auth.js';

/** One row per text, per language, per translator. Arabic stays canonical in the content tables. */
export const translations = pgTable(
  'translations',
  {
    id: contentId(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    lang: text().notNull(),
    text: text().notNull(),
    /** Empty string when unknown, so (entity, lang, translator, origin) can be a plain unique key. */
    translator: text().notNull().default(''),
    origin: translationOrigin().notNull(),
    /** AI model used, for origin = machine. */
    model: text(),
    glossaryVersion: text(),
    reviewStatus: reviewStatus().notNull().default('pending'),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    sourceId: contentRef().references(() => sources.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('translations_entity_lang_status_idx').on(
      t.entityType,
      t.entityId,
      t.lang,
      t.reviewStatus,
    ),
    // At most one row per entity, language, translator and origin, so imports upsert.
    unique('translations_entity_lang_translator_uq').on(
      t.entityType,
      t.entityId,
      t.lang,
      t.translator,
      t.origin,
    ),
    index('translations_reviewed_by_idx').on(t.reviewedBy),
    index('translations_source_idx').on(t.sourceId),
    index('translations_review_queue_idx')
      .on(t.reviewStatus, t.lang)
      .where(sql`${t.reviewStatus} = 'pending'`),
  ],
);
