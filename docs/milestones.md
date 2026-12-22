# Milestones

| #   | Milestone                                                                 | Status      |
| --- | ------------------------------------------------------------------------- | ----------- |
| 0   | Foundation: monorepo, Docker Compose, env, lint/format, CI, health checks | done        |
| 1   | Database: schema, migrations, indexes, seeds, licence register            | done        |
| 2   | Importers                                                                 | done        |
| 3   | API core                                                                  | done        |
| 4   | Design system                                                             | done        |
| 5   | Web reader                                                                | done        |
| 6   | Auth + personal                                                           | done        |
| 7   | Search                                                                    | done        |
| 8   | PWA                                                                       | done        |
| 9   | Admin + translation                                                       | next        |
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

## Milestone 2: Importers

Built: `data/importers` with importers for Thaqalayn, Tanzil, fawazahmed0/quran-api and
Ciyoku/BooksCollection; download-once raw storage with SHA-256 manifests; idempotent upserts on
natural keys; `import_jobs` records; heuristic isnad/matn split and grading parser; the
`pnpm run import <kind>` CLI; `pnpm seed:dev` now adds a small real subset; the workers' `import`
queue runs the same code. Migration 0003 adds book categories (aqaid, rijal, usul, language) and a
plain unique key on translations.

Verified: full import of all four sources on the dev stack (26,154 hadith, 6,236 ayahs with five
translations, 36,294 text-book pages) in about 2¼ minutes; a second full run leaves all 14 table
counts identical; 17 importer tests (offline fixtures cut from the real downloads) cover
idempotency, licence attachment, pairing, edge cases found in the real data, and verbatim Quran
text; a real job ran through BullMQ end to end. 58 tests in total pass.

Not done: French Nahj al-Balagha rows, narrator resolution, duas (no cleared source), Urdu surah
names, printed page numbers for text books, author merging. Monthly sync diffs are milestone 9.
See [data-import.md](data-import.md).

## Milestone 3: API core

Built: every read endpoint in spec §8.2 and §8.4, plus text-book pages, the licence register and
the Quran translation list. Zod schemas drive validation, serialisation and the OpenAPI 3.1
document; `@hl/api-client` is generated from it (openapi-typescript + openapi-fetch). ETags and
304s, CDN cache headers, a per-IP rate limit shared through Redis, CORS, security headers and one
error format. Visibility follows the licence rules on every route, including offline packs.
See [api.md](api.md).

Fixed along the way: migration 0004 renames `books.cover_r_2_key` and `pdf_pages.image_r_2_key`
(a Drizzle naming slip from milestone 1); the BooksCollection importer now records each chapter's
start page, so chapters that begin mid-page link to the right page.

Verified: 29 API tests run the real importers on the offline fixtures and cover filters, licence
visibility (draft, uncleared and non-commercial books), labelled translations, navigation across
volumes, citations in two locales, Quran scripts and translators, offline packs and their 304s,
errors, rate limits, CORS and the typed client. The OpenAPI document validates with Redocly
(warnings only), and a test fails if the committed copy drifts. 85 tests in total pass.

Not done: word-by-word Quran data and transliteration (no cleared source imported yet, so
`words=true` returns empty lists), duas (no cleared source), narrator records (the API serves them
once milestone 9 creates them), per-user rate limits and `continueReading` (milestone 6). The hadith
of the day is chosen automatically from short sahih-graded hadith; editorial curation is milestone 9.

## Milestone 4: Design system

Built: `@hl/ui` with design tokens for light, sepia and dark (generated into `tokens.css`; a test
fails on drift), the type scale, the paper grain and the geometric ornaments (header band, divider,
rosette); primitives (button, field, search bar, chip, card, list row, skeleton, empty state);
content components (grading badge, translation badge, citation chip, generated book covers, book
card, hadith card in four layouts); interactive components (segmented control, tabs, bottom sheet,
modal, toast); sidebar, bottom navigation and top bar. `@hl/shared` gained the English, Urdu and
Arabic UI strings with locale-aware numbers. The web app moved under `/[locale]` with RTL, fonts
self-hosted through Fontsource, reader preferences in a cookie (so the first paint is right) and a
style guide at `/en/design`.

Verified: 10 UI tests, including WCAG AA contrast for body text and AAA for reading text in every
theme; screenshots in all three themes and locales, phone and desktop, with no console errors.

## Milestone 5: Web reader

Built: home (hadith of the day, books, continue reading, ask entry), library with category, kind and
language filters in grid or list, book pages with metadata, translators, source and licence, volume
contents, the chapter reader, the text-book page reader, the hadith page (gradings with an
explanation sheet, the chain linked to narrators, footnotes, Quran references, citation, related
hadith, JSON-LD), narrator pages, the Quran (surah list, surah reader in Uthmani or Indo-Pak script,
word by word when data exists) and duas. Reader settings (languages, view mode, text size, Urdu
font, theme) apply instantly through attributes on `<html>`, so no re-render is needed. Swipe and
arrow keys move between hadith, chapters, pages and surahs, mirrored in RTL. Copy with citation,
share, a share image drawn in the app's own type, bookmarks and reading progress kept in IndexedDB
for guests, and book downloads for offline reading. 404 and error pages, sitemap, robots, hreflang
and an Open Graph image.

API changes: chapters by reading path, prev/next carry that path, hadith include related hadith,
and section or chapter number 0 is accepted (Al-Kafi's introduction is section 0).

Verified: every route answers against the full imported data (chapters in 30–50 ms server time);
9 Playwright tests (`pnpm --filter @hl/web e2e`, desktop and phone) cover the spec flow from home to
a hadith, language toggles kept across reloads, RTL arrow-key navigation, bookmarks and continue
reading, RTL layout and 404s. Screenshots show no console errors.

Not done: the Open Graph image shows the English translation only, because the server-side renderer
does not shape Arabic (the in-app share image does). Highlights and notes, and syncing bookmarks to
an account, come with milestone 6.

## Milestone 6: Auth + personal

Built: email and password accounts (argon2id), email verification and password reset by link or
6-digit code (10 minutes, locked after 5 wrong tries), Google sign-in, web sessions in httpOnly
cookies and Bearer + rotating refresh tokens for native apps, CSRF protection for cookie writes,
roles with `requireRole`, per-session rate limits and a tighter limit on credential endpoints.
Personal data: bookmarks with collections, highlights, notes, reading progress, history, settings,
notifications and device list, plus `/v1/me/sync`, which merges offline and guest changes by
`updatedAt`. See [api.md](api.md).

Web: sign in, register (with code entry), forgot and reset password, verify email, profile with
devices, password change and account deletion, bookmarks, notes, history and settings pages.
Guests keep everything in IndexedDB; on sign-in it merges into the account and then syncs in the
background (after each change, when back online, every 5 minutes). Reading preferences follow the
account. Highlights use the CSS Custom Highlight API, so the text's markup never changes. A
sources page lists every cleared source and its licence.

Dev fallbacks: mail is logged instead of sent when `SMTP_HOST` is empty; a page labelled
DEV FALLBACK stands in for Google when its keys are empty. Neither runs in production.

Verified: 27 new API tests (58 in the API, 128 in total) cover registration, verification by link
and code, sign-in, logout, token rotation, forged and expired tokens, reset by link and by code,
code expiry and lock-out, Google (state, nonce, open redirects, linking by verified email, absent
in production), CSRF, rate limits, roles, ownership checks between users, every personal route
and sync merge rules. 4 new Playwright tests: a guest bookmark merged into a new account and seen
on a second device, sign-out clearing the device, reset by code, Google via the dev stand-in, and
highlights and notes kept across reloads.

Not done: Google sign-in for native apps (needs a native client id; the web flow is complete),
push notifications (the subscriptions table exists; sending is milestone 8), onboarding slides
(the settings page covers the preference choices).

## Milestone 7: Search

Built: a `@hl/search` package with Meilisearch index definitions for hadith, books and chapters,
the Quran, text-book pages, duas and narrators; document builders that read Postgres and apply
the licence rule; an indexer that rebuilds into a fresh index and swaps it in atomically (or
replaces one book in place); and the query layer with a Postgres fallback. `GET /v1/search`
returns results grouped by scope with highlighted snippets and a link target. The workers'
`reindex` queue runs the indexer, and a rebuild is queued after each import. CI now runs
Meilisearch as a service.

Web: `/[locale]/search` with the home search bar feeding it, scope chips, filters (book, grade,
has translation, exact phrase), grouped results with highlighted matches, paging within a scope,
recent searches kept on the device, and a notice when the fallback is in use. It works without
JavaScript (a plain GET form).

Measured on the dev library: 82,572 documents (26,154 hadith, 13,888 books and chapters, 6,236
ayahs, 36,294 pages) indexed in 2 min 45 s; queries over all scopes take 10–120 ms in Meilisearch
and about 0.5 s in the Postgres fallback.

Tuning found by testing real queries: the Arabic article ال is tokenised on its own, so it is a
stop word (otherwise every document matches); every query word must match; typo tolerance is off
for Arabic-script fields (نماز matched نازلة).

Verified: 12 API tests on the importers' fixtures (vowelled and plain spellings, alef forms,
translations, Quran, exact phrase, book and grade filters, paging, unpublished books never
indexed, caching, fallback when the engine is down, validation), a worker test, and 2 Playwright
tests (home search → scope → grade filter → open a hit → recent searches; no results; Urdu RTL).

Not done: the dictionary scope (milestone 11); PDF pages are indexed by the PDF pipeline
(milestone 10); semantic (vector) retrieval comes with Ask AI (milestone 13). Duas and narrators
are indexed but the dev library has no cleared dua source or narrator data yet, so those groups are
empty. A React hydration warning appeared once in the first Playwright run after a server start
and did not recur in 27 further runs.

## Milestone 8: PWA

Built:

- Install: a manifest per locale (`/{locale}/manifest.webmanifest`, so an installed app opens in
  its reader's language and direction), icons drawn from the rosette (any, maskable, Apple touch,
  notification badge), shortcuts to search, library and downloads, and an install prompt (Chrome's
  prompt, or Add to Home Screen instructions on iOS Safari; dismissing it hides it for 30 days).
- Service worker (Serwist, `apps/web/app/sw.ts`): app files precached; pages network-first with
  the last copy of each page kept (300 pages, 30 days); personal data, sign-in pages and book packs
  never cached by the worker. When a page is neither online nor cached, the precached offline page
  is served at that address and renders it from the downloaded book in IndexedDB: book contents,
  chapters, single hadith and text-book pages, with swipe and reading settings. Pages that are not
  downloaded show the list of books on the device. A new version waits until the reader chooses
  "Reload"; the page never reloads by itself (Serwist's reload-when-online is off, so a reader's
  place and unsaved notes are kept).
- Downloads: multi-volume books download volume by volume (Al-Kafi: 8 packs of about 15 MB,
  instead of one ~120 MB response), with progress. A Downloads screen lists each pack with size
  and version, updates packs whose server version moved on, and removes them; storage use is shown.
- Offline states: a banner while offline, a notice when the connection returns, offline badge on
  pages read from downloads. Swipe navigation does a document navigation when offline instead of
  Next's client navigation, which would fail and reload the page.
- Pull-to-refresh in the installed app (browsers have their own), skipped on horizontal swipes,
  form fields and dialogs; it refreshes the page data and syncs personal data.
- Web push: subscribe/unsubscribe per device from Settings, `notify()` for producers, dead
  subscriptions removed, a test endpoint; VAPID with a labelled dev fallback (see api.md).

Bugs found while testing and fixed: the first install reloaded the page under the reader
(controller change), Serwist's default reload-on-online cancelled navigations and would have lost
the reader's place, swipe prefetch reloaded offline pages, and the size line on the Urdu downloads
screen was reordered by the bidi algorithm.

Verified: 5 API tests for push (key, auth and https checks, idempotent subscribe, sending, dead
subscription removal, ownership, dev fallback and production behaviour); 2 Playwright tests:
manifest and icons and the worker controlling the page; download Al-Kafi, go offline, open a
chapter and a hadith never visited online, see the "not saved" page with the downloads list, then
remove all 8 packs. The offline test passed 10 times in a row. Full suite: 19 passed (desktop and
phone), 7 skipped on phone by design.

Not done: background sync of downloads (packs update when the reader opens Downloads or presses
Update); pushing from content events (the producers arrive with review and new-content features in
milestone 9); Lighthouse was not run here (no Lighthouse in this environment).
