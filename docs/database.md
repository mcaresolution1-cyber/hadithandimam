# Database

PostgreSQL 16 with `vector` (pgvector), `pg_trgm` and `pgcrypto`. Schema in
`packages/db/src/schema/*.ts` (Drizzle, snake_case columns); SQL migrations in `packages/db/drizzle/`.

```bash
pnpm db:migrate        # apply migrations (DATABASE_URL)
pnpm db:seed           # licence register + bootstrap admin (ADMIN_EMAIL)
pnpm seed:dev          # + a small [FIXTURE] book for local work
pnpm db:generate       # after editing the schema: write a new migration
```

## Conventions

- **Arabic is canonical.** Translations, gradings, audio and AI chunks point back to the Arabic
  row by `(entity_type, entity_id)`; every content row carries its source and licence.
- **Keys.** Content tables use `bigint` identity keys (short URLs like `/hadith/12345`); users and
  their private data use UUIDs.
- **Stable external IDs** (`external_ids` jsonb: Thaqalayn path, Tanzil verse key) let re-imports upsert.
- **Search columns** (`text_ar_norm`, `ocr_text_norm`, `text_norm`) hold `normalizeArabic()` output
  from `@hl/shared` and are never displayed. They carry trigram GIN indexes.
- **`chunks`** hold retrieval units for Ask: `embedding vector(EMBEDDING_DIM)` with an HNSW cosine
  index, and a generated `tsv` with a GIN index. Changing `EMBEDDING_DIM` needs a migration.
- **Personal data** (bookmarks, highlights, notes, collections) is soft-deleted (`deleted_at`) so
  offline clients can sync deletions by `updated_at`.
- **Sessions** store only token hashes and serve both web cookies and native Bearer/refresh tokens.

## Triggers (migration 0002)

- `*_set_updated_at` on every table with `updated_at`, so raw SQL writes keep sync correct.
- `books_publish_gate`: publishing needs a cleared source and a licence.
- `sources_publish_guard`: a source cannot lose clearance while it has published books.

## Tests

`pnpm --filter @hl/db test` resets the `hl_test` database (`TEST_DATABASE_URL`, created if
missing) and checks: every spec table exists, migrations are idempotent, every foreign key is
indexed, the trigram/HNSW/GIN indexes exist, seeds are idempotent, the publish gate holds,
`updated_at` triggers fire, and vector + full-text queries work.
