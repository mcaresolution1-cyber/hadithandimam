import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, tokenType, updatedAt, userId, userRole } from './_common.js';

export const users = pgTable(
  'users',
  {
    id: userId(),
    email: text().notNull(),
    emailVerified: boolean().notNull().default(false),
    /** argon2id hash; null for OAuth-only accounts. */
    passwordHash: text(),
    name: text(),
    image: text(),
    role: userRole().notNull().default('reader'),
    locale: text().notNull().default('en'),
    disabledAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Emails are matched case-insensitively.
  (t) => [uniqueIndex('users_email_lower_uq').on(sql`lower(${t.email})`)],
);

/**
 * Sessions back both web cookies and native refresh tokens.
 * Only a hash of the token is stored.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull(),
    /** 'web' (cookie) or 'native' (Bearer + refresh token). */
    client: text().notNull().default('web'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    ip: text(),
    userAgent: text(),
    createdAt: createdAt(),
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('sessions_token_hash_uq').on(t.tokenHash),
    index('sessions_user_idx').on(t.userId),
  ],
);

/** External identity providers (Google OAuth). */
export const accounts = pgTable(
  'accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text().notNull(),
    providerAccountId: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('accounts_provider_account_uq').on(t.provider, t.providerAccountId),
    index('accounts_user_idx').on(t.userId),
  ],
);

export const verificationTokens = pgTable(
  'verification_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Email address the token was issued for. */
    identifier: text().notNull(),
    tokenHash: text().notNull(),
    type: tokenType().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    attempts: integer().notNull().default(0),
    consumedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('verification_tokens_identifier_type_idx').on(t.identifier, t.type),
    uniqueIndex('verification_tokens_token_hash_uq').on(t.tokenHash),
  ],
);
