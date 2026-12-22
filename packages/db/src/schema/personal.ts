import { sql } from 'drizzle-orm';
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
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { contentRef, createdAt, entityType, updatedAt } from './_common.js';
import { users } from './auth.js';
import { books } from './catalogue.js';

const owner = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });
/** Soft delete keeps tombstones so offline clients can sync deletions. */
const deletedAt = () => timestamp({ withTimezone: true });

export const collections = pgTable(
  'collections',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    name: text().notNull(),
    isPublic: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('collections_user_idx').on(t.userId)],
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    collectionId: uuid().references(() => collections.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex('bookmarks_user_entity_uq').on(t.userId, t.entityType, t.entityId),
    index('bookmarks_collection_idx').on(t.collectionId),
  ],
);

export const highlights = pgTable(
  'highlights',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    lang: text().notNull(),
    start: integer().notNull(),
    end: integer().notNull(),
    color: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('highlights_user_entity_idx').on(t.userId, t.entityType, t.entityId)],
);

export const notes = pgTable(
  'notes',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    bodyMd: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('notes_user_entity_idx').on(t.userId, t.entityType, t.entityId)],
);

export const readingProgress = pgTable(
  'reading_progress',
  {
    userId: owner(),
    bookId: contentRef()
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    lastEntityType: entityType().notNull(),
    lastEntityId: contentRef().notNull(),
    percent: real().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.bookId] }),
    index('reading_progress_book_idx').on(t.bookId),
  ],
);

export const readingHistory = pgTable(
  'reading_history',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    visitedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('reading_history_user_visited_idx').on(t.userId, t.visitedAt.desc())],
);

/** Optional server record of offline downloads (the packs themselves live on the device). */
export const downloads = pgTable(
  'downloads',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    entityType: entityType().notNull(),
    entityId: contentRef().notNull(),
    version: integer().notNull(),
    downloadedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('downloads_user_entity_uq').on(t.userId, t.entityType, t.entityId)],
);

export const settings = pgTable('settings', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  theme: text().notNull().default('auto'),
  fontAr: text().notNull().default('amiri'),
  sizeAr: integer().notNull().default(26),
  fontUr: text().notNull().default('nastaliq'),
  sizeUr: integer().notNull().default(22),
  sizeEn: integer().notNull().default(18),
  lineSpacing: real().notNull().default(2),
  layout: text().notNull().default('stacked'),
  numerals: text().notNull().default('arabic'),
  uiLocale: text().notNull().default('en'),
  translationsShown: jsonb().$type<string[]>().notNull().default(['en']),
  narratorPref: text(),
  updatedAt: updatedAt(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    type: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_user_unread_idx')
      .on(t.userId, t.createdAt.desc())
      .where(sql`${t.readAt} is null`),
    index('notifications_user_idx').on(t.userId),
  ],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: owner(),
    endpoint: text().notNull(),
    keys: jsonb().$type<{ p256dh: string; auth: string }>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('push_subscriptions_endpoint_uq').on(t.endpoint),
    index('push_subscriptions_user_idx').on(t.userId),
  ],
);
