# ADR 0001: Architecture and stack

Status: accepted (Milestone 0)

## Decision

- pnpm + Turborepo monorepo; TypeScript everywhere.
- One platform-neutral REST API (`/v1`, OpenAPI 3.1, Bearer + refresh tokens as well as cookies)
  so the v3 Android app reuses it without backend changes.
- PostgreSQL 16 + pgvector + pg_trgm as the system of record; Meilisearch for search with Postgres FTS
  as fallback; Redis + BullMQ for jobs; S3-compatible storage (Cloudflare R2 in production).
- Web on Cloudflare Workers via OpenNext (free tier); API, workers and data services on one
  Hostinger KVM 2 VPS with Docker Compose and Caddy.
- Every third-party integration (Gemini, R2, SMTP, Google OAuth, TTS, OCR) sits behind an interface
  with a clearly labelled local fallback, so every feature runs and is testable without keys.

## Consequences

- Local dev uses SeaweedFS as the S3 stand-in, because the official MinIO images are no longer
  published on Docker Hub. Code only speaks the S3 API, so R2 is a config change.
- TypeScript is pinned to 5.9 because typescript-eslint does not yet support TypeScript 7.
