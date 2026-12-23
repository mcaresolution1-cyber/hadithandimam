import { sql } from 'drizzle-orm';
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
  /** Character offsets of the segment in the passage as shown (end exclusive), when known. */
  from?: number;
  to?: number;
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
    /** TTS voice id (e.g. "gemini-Kore", "espeak-ar"); null for human narrators. */
    voice: text(),
    /** SHA-256 of the passage the audio reads; a changed text gets new audio. */
    textHash: text(),
    mime: text().notNull().default('audio/mpeg'),
    sizeBytes: integer(),
    license: text(),
    reviewStatus: reviewStatus().notNull().default('pending'),
    uploadedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('audio_tracks_entity_idx').on(t.entityType, t.entityId, t.lang),
    uniqueIndex('audio_tracks_tts_uq')
      .on(t.entityType, t.entityId, t.lang, t.voice, t.textHash)
      .where(sql`kind = 'tts'`),
    index('audio_tracks_review_idx').on(t.reviewStatus, t.createdAt),
    index('audio_tracks_uploaded_by_idx').on(t.uploadedBy),
  ],
);

export const dictionaryEntries = pgTable(
  'dictionary_entries',
  {
    id: contentId(),
    /** Root letters as the source gives them, in Arabic script (e.g. "قول"). */
    root: text(),
    /** Weak letters and hamza folded to "#" (see rootKey in @hl/shared), for matching sources. */
    rootKey: text(),
    lemma: text().notNull(),
    /** Lemma without vowels, for lookup and search. */
    lemmaNorm: text().notNull(),
    pattern: text(),
    pos: text(),
    /** 'camel' (lemmas and glosses from CAMeL Tools), 'lane', 'lisan', ... */
    lexicon: text().notNull(),
    /** Stable id within the lexicon (Lane's entry id, or CAMeL's lemma|pos). */
    entryKey: text().notNull(),
    /** Order inside the root article, for lexicons arranged by root. */
    position: integer(),
    definitionAr: text(),
    /** English article text; Arabic runs are wrapped in U+E002 … U+E003. */
    definitionEn: text(),
    glossEn: text(),
    glossUr: text(),
    /** Model that wrote gloss_ur (machine translation of gloss_en, `pnpm gloss:ur`); null if none. */
    glossUrModel: text(),
    /**
     * Latin transliterations of the lemma, normalised (transliterate in @hl/shared): "ilm",
     * "kitab", "salah salat". Space-separated; filled by `pnpm run import dictionary-translit`.
     */
    translit: text(),
    /** How many indexed words use this lemma (CAMeL lemmas). */
    freq: integer().notNull().default(0),
    sourceId: contentRef().references(() => sources.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('dictionary_entries_root_idx').on(t.root),
    index('dictionary_entries_root_key_idx').on(t.rootKey, t.lexicon),
    uniqueIndex('dictionary_entries_lexicon_key_uq').on(t.lexicon, t.entryKey),
    index('dictionary_entries_lemma_norm_trgm_idx').using('gin', sql`${t.lemmaNorm} gin_trgm_ops`),
    index('dictionary_entries_translit_trgm_idx').using('gin', sql`${t.translit} gin_trgm_ops`),
    index('dictionary_entries_source_idx').on(t.sourceId),
  ],
);

/**
 * Every distinct word form seen in the library, with its analysis. A tapped word is looked up
 * here by its exact (vowelled) form, then by its unvowelled form.
 */
export const wordForms = pgTable(
  'word_forms',
  {
    form: text().primaryKey(),
    norm: text().notNull(),
    lemmaId: contentRef().references(() => dictionaryEntries.id, { onDelete: 'set null' }),
    /** CAMeL's best analysis plus alternatives: { root, pos, pattern, gloss, num, gen, score, alts }. */
    analysis: jsonb().$type<Record<string, unknown>>(),
    freq: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('word_forms_norm_idx').on(t.norm), index('word_forms_lemma_idx').on(t.lemmaId)],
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
