import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  contentId,
  contentRef,
  createdAt,
  entityType,
  jobStatus,
  reviewStatus,
  submissionKind,
  updatedAt,
} from './_common.js';
import { users } from './auth.js';
import { sources } from './sources.js';
import type { ChunkCitation } from './pdf.js';

export const submissions = pgTable(
  'submissions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: submissionKind().notNull(),
    entityType: entityType(),
    entityId: contentRef(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: reviewStatus().notNull().default('pending'),
    reviewerId: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewerNote: text(),
    decidedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('submissions_user_idx').on(t.userId),
    index('submissions_reviewer_idx').on(t.reviewerId),
    index('submissions_status_idx').on(t.status, t.createdAt),
  ],
);

export const bookRequests = pgTable(
  'book_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    title: text().notNull(),
    author: text(),
    votes: integer().notNull().default(1),
    status: text().notNull().default('open'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('book_requests_user_idx').on(t.userId),
    index('book_requests_votes_idx').on(t.votes),
  ],
);

/** One vote per reader per request; book_requests.votes is the cached count. */
export const bookRequestVotes = pgTable(
  'book_request_votes',
  {
    requestId: uuid()
      .notNull()
      .references(() => bookRequests.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.requestId, t.userId] }),
    index('book_request_votes_user_idx').on(t.userId),
  ],
);

/**
 * AI work submitted in bulk (Gemini Batch API) or run directly: what was asked, its provider job
 * id while it runs, token usage and cost. Translation workers poll these until done.
 */
export const aiJobs = pgTable(
  'ai_jobs',
  {
    id: contentId(),
    kind: text().notNull(),
    params: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    /** Provider batch id (e.g. "batches/abc"); null for direct runs. */
    providerJob: text(),
    model: text().notNull(),
    status: jobStatus().notNull().default('queued'),
    itemCount: integer().notNull().default(0),
    stats: jsonb().$type<Record<string, number>>().notNull().default({}),
    inputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    costUsd: real().notNull().default(0),
    error: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('ai_jobs_status_idx').on(t.status),
    index('ai_jobs_created_by_idx').on(t.createdBy),
  ],
);

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    title: text(),
    createdAt: createdAt(),
  },
  (t) => [index('ai_conversations_user_idx').on(t.userId)],
);

export const aiQueries = pgTable(
  'ai_queries',
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid().references(() => aiConversations.id, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    question: text().notNull(),
    /** Hash of the normalised question, for the answer cache. */
    questionHash: text().notNull(),
    lang: text(),
    answer: text(),
    citations: jsonb().$type<(ChunkCitation & { chunkId: number })[]>().notNull().default([]),
    noSource: boolean().notNull().default(false),
    model: text(),
    feedback: integer(),
    createdAt: createdAt(),
  },
  (t) => [
    index('ai_queries_conversation_idx').on(t.conversationId),
    index('ai_queries_user_idx').on(t.userId),
    index('ai_queries_hash_idx').on(t.questionHash),
  ],
);

export const importJobs = pgTable(
  'import_jobs',
  {
    id: contentId(),
    sourceId: contentRef().references(() => sources.id, { onDelete: 'set null' }),
    kind: text().notNull(),
    params: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    status: jobStatus().notNull().default('queued'),
    stats: jsonb().$type<Record<string, number>>().notNull().default({}),
    log: text(),
    startedAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('import_jobs_source_idx').on(t.sourceId),
    index('import_jobs_status_idx').on(t.status),
  ],
);

export const syncDiffs = pgTable(
  'sync_diffs',
  {
    id: contentId(),
    sourceId: contentRef()
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    entityType: entityType().notNull(),
    entityId: contentRef(),
    diff: jsonb().$type<Record<string, unknown>>().notNull(),
    status: reviewStatus().notNull().default('pending'),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('sync_diffs_source_idx').on(t.sourceId),
    index('sync_diffs_decided_by_idx').on(t.decidedBy),
    index('sync_diffs_status_idx').on(t.status),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: contentId(),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    action: text().notNull(),
    entityType: text().notNull(),
    entityId: text(),
    before: jsonb(),
    after: jsonb(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_log_actor_idx').on(t.actorId),
    index('audit_log_entity_idx').on(t.entityType, t.entityId),
    index('audit_log_at_idx').on(t.at.desc()),
  ],
);
