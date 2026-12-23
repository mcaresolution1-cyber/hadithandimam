# Hadith Library

A Shia hadith and Islamic library: a structured hadith reader, Quran and duas, PDF books,
Urdu-first translations, narrated audio, a tap-on-word Arabic dictionary and a
citation-locked "Ask the Library". Web/PWA first; the Android app (v3) reuses the same `/v1` API.

The product name is configurable with `APP_NAME` (default "Hadith Library").

## Layout

```
apps/api        Fastify + Drizzle REST API under /v1, OpenAPI at /v1/openapi.json, docs at /docs
apps/workers    BullMQ workers: import, sync, ocr, embed, translate, tts, reindex, backup
apps/web        Next.js 15 App Router PWA
apps/mobile     v3 placeholder (TWA, then Capacitor)
packages/db     Drizzle schema, migrations, seeds
packages/shared Types, zod schemas, Arabic/Urdu normaliser, citation formatter
packages/ui     Design system
packages/api-client  Typed client generated from OpenAPI
data/           Importers, raw downloads (gitignored), glossary
infra/          Docker Compose, Caddy, backups
docs/           ADRs, licence register, runbook
```

## Quick start

Needs Node 22, pnpm 10 and Docker. PDF ingestion also needs poppler and Tesseract with Arabic,
Urdu and Persian data (`apt-get install poppler-utils tesseract-ocr tesseract-ocr-ara
tesseract-ocr-urd tesseract-ocr-fas`, or `brew install poppler tesseract tesseract-lang`); without
them the PDF fixtures are skipped and their tests are skipped.

```bash
cp .env.example .env
pnpm install
pnpm infra:up          # postgres+pgvector, redis, meilisearch, local S3
pnpm build
pnpm db:migrate
pnpm db:seed           # licence register
pnpm seed:dev          # fixture book, sample PDFs + a small real subset (downloads once into data/raw)
pnpm run import all    # optional: the full library, ~2 minutes
pnpm search:reindex    # build the Meilisearch indexes
pnpm dev               # api :4000, web :3000, workers
```

Machine translation (results wait in the review queue; without `GEMINI_API_KEY` a labelled dev
fallback stores placeholders only):

```bash
pnpm translate --lang ur --book al-kafi --limit 50
pnpm translate --lang ur --batch       # Gemini Batch API, about half the price
pnpm translate --collect               # store finished batch results
```

PDFs: admins upload them at `/admin/pdfs` (text extraction and OCR run in the workers' `ocr`
queue) and review OCR at `/admin/ocr`; readers can offer one from `/requests`. See
[docs/data-import.md](docs/data-import.md#pdf-ingestion-milestone-10).

Dictionary: tapping an Arabic word anywhere in the reader opens its lemma, root, meaning and
Lane's Lexicon article; `/dictionary` searches words. The data needs CAMeL Tools once:

```bash
bash data/python/setup.sh          # Python virtualenv + calima-msa-r13 data (GPL v2), ~125 MB
pnpm run import dictionary         # Lane's Lexicon, then the lemma index (~6 minutes for all hadith)
```

Full stack in containers: `docker compose -f infra/docker-compose.yml --profile app up -d --build`.

## Checks

```bash
pnpm ci                # prettier, eslint, tsc, vitest
```

Database integration tests use `TEST_DATABASE_URL` (the `hl_test` database created by `infra/postgres/init.sql`).

See [docs/data-import.md](docs/data-import.md) for importer details and [docs/api.md](docs/api.md) for the API (docs at http://localhost:4000/docs).

## Status

See [docs/milestones.md](docs/milestones.md), and [docs/mobile-ux.md](docs/mobile-ux.md) for the
mobile-first blueprint (five tabs, worship tools, reader rules) item by item.
