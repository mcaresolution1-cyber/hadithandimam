import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  audioKind,
  contentId,
  contentRef,
  createdAt,
  entityType,
  reviewStatus,
  updatedAt,
} from './_common.js';
import { hadith } from './catalogue.js';
import { sources } from './sources.js';
import { users } from './auth.js';

export interface AudioTiming {
  /** Segment index or sentence id within the text. */
  seg: number;
  startMs: number;
  endMs: number;
}

export const audioTracks = pgTable(
  'audio_tracks',
  {
    id: contentId(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    lang: text().notNull(),
    narratorName: text(),
    kind: audioKind().notNull(),
    r2Key: text().notNull(),
    durationS: integer(),
    timings: jsonb().$type<AudioTiming[]>().notNull().default([]),
    license: text(),
    reviewStatus: reviewStatus().notNull().default('pending'),
    uploadedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('audio_tracks_entity_idx').on(t.entityType, t.entityId, t.lang),
    index('audio_tracks_uploaded_by_idx').on(t.uploadedBy),
  ],
);

export const dictionaryEntries = pgTable(
  'dictionary_entries',
  {
    id: contentId(),
    root: text(),
    lemma: text().notNull(),
    pattern: text(),
    pos: text(),
    /** 'lisan', 'lane', ... (public-domain lexicons only). */
    lexicon: text().notNull(),
    definitionAr: text(),
    glossEn: text(),
    glossUr: text(),
    sourceId: contentRef().references(() => sources.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('dictionary_entries_root_idx').on(t.root),
    uniqueIndex('dictionary_entries_lemma_lexicon_uq').on(t.lemma, t.lexicon),
    index('dictionary_entries_source_idx').on(t.sourceId),
  ],
);

export const wordIndex = pgTable(
  'word_index',
  {
    lemmaId: contentRef()
      .notNull()
      .references(() => dictionaryEntries.id, { onDelete: 'cascade' }),
    hadithId: contentRef()
      .notNull()
      .references(() => hadith.id, { onDelete: 'cascade' }),
    tokenPos: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.hadithId, t.tokenPos] }),
    index('word_index_lemma_idx').on(t.lemmaId),
  ],
);

export const glossaryTerms = pgTable(
  'glossary_terms',
  {
    id: contentId(),
    termAr: text().notNull(),
    preferredUr: text(),
    preferredEn: text(),
    notes: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('glossary_terms_term_ar_uq').on(t.termAr)],
);
