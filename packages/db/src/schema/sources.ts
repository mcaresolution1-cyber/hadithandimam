import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { contentId, createdAt, permissionStatus, updatedAt } from './_common.js';

/** Licence register: every content row points at a source with its licence and attribution. */
export const sources = pgTable(
  'sources',
  {
    id: contentId(),
    /** Stable machine key, e.g. "thaqalayn", "tanzil". */
    key: text().notNull(),
    name: text().notNull(),
    url: text(),
    license: text(),
    attributionText: text(),
    termsUrl: text(),
    importedAt: timestamp({ withTimezone: true }),
    checksum: text(),
    commercialOk: boolean().notNull().default(false),
    permissionStatus: permissionStatus().notNull().default('pending'),
    notes: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('sources_key_uq').on(t.key)],
);

export const authors = pgTable(
  'authors',
  {
    id: contentId(),
    nameAr: text(),
    nameEn: text(),
    nameUr: text(),
    deathYearAh: integer(),
    bioMd: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('authors_name_en_idx').on(t.nameEn)],
);
