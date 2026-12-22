# Milestones

| #   | Milestone                                                                 | Status      |
| --- | ------------------------------------------------------------------------- | ----------- |
| 0   | Foundation: monorepo, Docker Compose, env, lint/format, CI, health checks | done        |
| 1   | Database: schema, migrations, indexes, seeds, licence register            | in progress |
| 2   | Importers                                                                 | not started |
| 3   | API core                                                                  | not started |
| 4   | Design system                                                             | not started |
| 5   | Web reader                                                                | not started |
| 6   | Auth + personal                                                           | not started |
| 7   | Search                                                                    | not started |
| 8   | PWA                                                                       | not started |
| 9   | Admin + translation                                                       | not started |
| 10  | PDF + OCR                                                                 | not started |
| 11  | Dictionary                                                                | not started |
| 12  | Audio                                                                     | not started |
| 13  | Ask AI                                                                    | not started |
| 14  | Hardening                                                                 | not started |

## Milestone 0: Foundation

Built: workspace config (pnpm, Turborepo, TS 5.9, ESLint 9, Prettier), `.env.example` with every
variable from the spec, Fastify API with `/health` (checks Postgres and Redis, 503 when degraded),
`/v1` and `/v1/openapi.json`, BullMQ workers for all 8 queues with `/health`, minimal Next.js 15 app
with `/health`, Dockerfiles, Docker Compose (Postgres+pgvector, Redis, Meilisearch, S3, migrate, api,
workers, web, Caddy), nightly backup script, GitHub Actions CI.

Verified: `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (22 tests) pass; data services
come up healthy; extensions `vector`, `pg_trgm`, `pgcrypto` present; API `/health` returns ok against
real Postgres and Redis; S3 put/get works; workers `/health` ok.

Stubbed: worker job processors throw "not implemented" until their milestone; web is a placeholder page.

## Milestone 1: Database

Built: Drizzle schema for all 46 spec tables (`packages/db/src/schema`), three migrations
(extensions; schema with every unique constraint and index from spec §4, including trigram GIN on
normalised Arabic, HNSW cosine on `chunks.embedding`, GIN on `chunks.tsv` and `hadith.external_ids`;
triggers), a database-level licence publish gate, `updated_at` triggers, migrate and seed CLIs,
the licence register for all §6 sources, a bootstrap admin from `ADMIN_EMAIL`, and a dev seed with a
clearly labelled `[FIXTURE]` book. Shared `canPublish()` adds the non-commercial rule.

Verified: 15 database integration tests pass against Postgres 16 + pgvector; `pnpm db:migrate` and
`pnpm seed:dev` run twice on the dev database with unchanged row counts (13 sources, 1 book,
6 fixture hadith, 46 tables); full `pnpm build / lint / typecheck / test` green (40 tests).

Decisions: content keys are `bigint` identities, user data keys are UUIDs; personal data is
soft-deleted for offline sync; sessions store token hashes only and serve cookies and native tokens.
Auth tables follow the spec's shape; the auth library choice is made in milestone 6.

Not yet: graders and narrators are created by the Thaqalayn importer (milestone 2), not seeded.
