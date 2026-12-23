# Milestones

| #   | Milestone                                                                 | Status |
| --- | ------------------------------------------------------------------------- | ------ |
| 0   | Foundation: monorepo, Docker Compose, env, lint/format, CI, health checks | done   |
| 1   | Database: schema, migrations, indexes, seeds, licence register            | done   |
| 2   | Importers                                                                 | done   |
| 3   | API core                                                                  | done   |
| 4   | Design system                                                             | done   |
| 5   | Web reader                                                                | done   |
| 6   | Auth + personal                                                           | done   |
| 7   | Search                                                                    | done   |
| 8   | PWA                                                                       | done   |
| 9   | Admin + translation                                                       | done   |
| 10  | PDF + OCR                                                                 | done   |
| 11  | Dictionary                                                                | done   |
| 12  | Audio                                                                     | done   |
| 13  | Ask AI                                                                    | done   |
| 14  | Hardening                                                                 | done   |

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

## Milestone 9: Admin, translation and review

Built:

- `@hl/ai`: one provider interface for generation, embeddings and the Batch API. Gemini over REST
  (key in a header, never in the URL or the client bundle). Without `GEMINI_API_KEY` a dev
  fallback is used outside production: every output starts with
  "[DEV FALLBACK: no AI key configured; this is not a real translation or answer]", and its
  embeddings are deterministic hashed bags of words. In production with no key, AI features are
  off rather than serving placeholders.
- Glossary: `data/glossary/terms.csv` (31 terms, a starter list marked "needs scholar review" on
  every row), `pnpm run import glossary`, editable in the admin. The terms that occur in a text
  go into its prompt; each machine translation stores the glossary version (a hash) and model.
- Machine translation (`pnpm translate`, the `translate` queue, or Admin → Translations): Arabic
  to Urdu directly, most-read books first, only hadith with no translation in that language.
  Never re-translates approved text and never overwrites a published translation (enforced in
  the SQL upsert, tested); a rejected draft is retried only with a different model or glossary.
  Direct runs stop at a cost cap; Batch API jobs are recorded in `ai_jobs` and collected every
  10 minutes by the workers. Replies are validated (JSON, right script) before they are stored.
- Review: Admin → Translations shows the Arabic beside each draft; approve, edit then approve, or
  reject. Approved machine and community translations carry reviewer credit
  ("Reviewed by …") in the API and the reader.
- Contributions: "Suggest a correction" on the hadith page (a correction of the Arabic, a
  translation, grading or reference, or a new translation); "My contributions" in the profile;
  book requests with one vote per reader. Reviewers approve or decline with a note; the reader
  gets an in-app notification (and push, when subscribed). Approved translations go live as
  community translations credited to the contributor.
- Monthly sync: the workers re-download each Thaqalayn volume into a dated folder under
  `data/raw/thaqalayn/sync/` (earlier copies are kept), skip volumes whose upstream version did
  not change, and record changed Arabic, changed English, new hadith and missing hadith in
  `sync_diffs`. Nothing changes until an admin approves a diff; a diff whose row changed in the
  meantime is refused. Admins get an in-app notification when there is something to review.
- Admin CMS (`/{locale}/admin`, desktop-first, works on phones, in all three languages):
  dashboard, translation queue with "translate the gaps" and AI job costs, submissions, book
  requests, glossary, licence register and publishing, sync diffs, users and roles, audit log.
  Every route checks the role on the server; every write is audited.
- Database: migration 0005 adds `book_request_votes` and `ai_jobs`.

Verified: 8 tests in `@hl/ai` (glossary selection and version, reply validation, dev fallback,
Gemini request shape and batch parsing with a stubbed fetch); 5 pipeline tests in the workers
(pending drafts, never touching approved or published text, the cost cap, batch collection);
4 sync tests and the CSV parser and glossary import in `@hl/data`; 16 admin API tests (role
checks, CSRF, review with edits and credit, submissions, votes, the publish gate through the
API, roles and disabling, glossary audit, job queueing, sync approval); one Playwright test of
the whole flow in the browser (reader suggests and requests, reviewer approves, machine draft
reviewed beside its Arabic, reader notified). Full suite: 20 passed. CI: 181 unit and
integration tests.

Not done or stubbed:

- No Gemini key here, so the Gemini calls are tested against a stubbed `fetch` only. The Batch
  API response is parsed defensively (`response.inlinedResponses` or `metadata.output`), but has
  not been checked against a live job.
- Chapter titles, duas and PDF pages are not machine-translated yet (hadith only; PDF pages
  arrive with milestone 10).
- Arabic text corrections from readers are accepted for an editor but not applied automatically
  (there is no editor for the Arabic in the admin; Thaqalayn sync is the way the Arabic changes).
- A new chapter upstream needs a full import; the sync proposes only hadith in known chapters.
- Known intermittent: one Playwright run in about 80 saw a page error on the phone layout during
  the reader flow (it did not recur in 78 repeated runs); recorded for milestone 14.

## Milestone 10: PDF library and OCR

Built:

- `@hl/storage`: one interface for object storage, with S3/R2 (`S3_ENDPOINT`, `S3_BUCKET`, path
  style; SeaweedFS locally) and a local-folder fallback (`STORAGE_DIR`) that is refused in
  production. The API serves PDF files and page images from it; nothing is public in the bucket.
- Ingestion pipeline (`data/importers/pdf/`, run by the workers' `ocr` queue): stores the file
  by SHA-256, reads the text layer with poppler, and trusts it only if Tesseract OCR of the two
  fullest pages agrees with it. Arabic text layers written by many tools are garbled; the
  fixture's measured 0.59 against 0.89 for clean text. Otherwise every page is OCR'd at 300 dpi
  (`ara`, `urd+ara`, `fas+ara`) with per-line confidence, and lines of stray vowel marks are
  dropped. Display and thumbnail JPEGs per page; running heads and page numbers stripped from the
  search text; one Ask chunk per page with its citation; status `review` while any page is under
  `OCR_REVIEW_THRESHOLD`. A re-run never overwrites a page a reviewer corrected.
- Search: PDF pages join the `pages` index (`pdf_page` hits, filterable by `ocr` trust) and the
  Postgres fallback.
- PDF reader (`/{locale}/pdf/{id}?page=n`): page image with zoom, paper/sepia/night, page jump,
  arrow keys (mirrored for right-to-left books), thumbnails, search inside the book, the page
  text with its trust badge (digital text, OCR reviewed, OCR not yet reviewed), confidence and
  the lines the OCR was unsure of, citation copy, PDF download, bookmarks and reading progress
  (entity type `pdf_page`). Signed-in readers can machine-translate a page into Urdu or English:
  cached per page, shown side by side with the amber "Machine · pending review" badge, rate
  limited, and stopped by `AI_DAILY_BUDGET`. Book pages list their PDF copies.
- Admin: PDFs (upload against an existing book, or a new draft book under a licence-register
  source; an ingestion monitor with status, log and "run again") and OCR review (page image
  beside editable text, least confident first, approve or reject). Readers can offer a PDF from
  the requests page with a required rights statement; an admin approves it against a source,
  which creates a draft book and starts OCR. Publishing stays behind the licence gate.
- Test fixtures: two 2-page PDFs typeset from the Thaqalayn fixture rows (CC BY 4.0), one scanned
  and one with a text layer, imported as a published book clearly titled "test fixture"
  (`pnpm run import pdf-fixtures`, also run by `seed:dev`).
- Database: migrations 0006 (ingest log, thumbnails, reviewer on pages) and 0007 (index).
- CI and the workers image install poppler and Tesseract with Arabic, Urdu and Persian.

Verified: 4 storage tests (one live S3 round trip against SeaweedFS when `S3_TEST_ENDPOINT` is
set); 11 pipeline tests (text utilities, registration and dedupe, a trusted text layer, a
garbled layer caught by the OCR check, real Tesseract OCR of the scan, reviewer corrections kept
on re-ingest); 11 API tests (visibility, pages, images, search, translate with cache, budget and
no-provider 503s, uploads with 413, admin roles, OCR approval, PDF submissions approved into a
draft book); one Playwright spec (a guest reads, pages and searches; a reader translates a page;
a reviewer approves an OCR page; the fixture rows are put back afterwards). Full suite:
24 passed. CI: 206 unit and integration tests.

Not done or stubbed:

- OCR is Tesseract only. On the clean fixtures it reaches 0.55–0.65 mean confidence and misreads
  some vowelled words; Nastaliq Urdu and old lithographs will be worse. Every OCR page is marked
  unreviewed until a reviewer approves it, and the reader always shows the page image.
- `OCR_ENGINE` is read for documentation only; there is no second engine behind it yet.
- Page translation uses the dev fallback here (no Gemini key), so the stored text is the
  labelled placeholder.
- Large PDFs are processed in one job (a page pool of 2). There is no resume from the middle of a
  failed run; "run again" starts over, and the pages already corrected are kept.
- The PDF reader is not available offline (milestone 8 offline packs cover text books only).

## Milestone 11: Arabic dictionary

Built:

- Lane's Lexicon importer (`pnpm run import lane`): the Perseus TEI edition with the Lane's
  Lexicon project's corrections (`laneslexicon/xml`), 44,820 entries under 4,999 roots in article
  order, Lane's Buckwalter variant converted to Arabic, Arabic runs marked inside the English
  definitions. About 25 s, idempotent.
- Lemma index (`pnpm run import word-index`): every distinct word form in the hadith and the
  Quran is analysed once by CAMeL Tools (`calima-msa-r13` with its MLE disambiguator) through a
  small Python helper (`data/python/`, set up by `setup.sh`). Lemmas become `camel` dictionary
  entries (root, part of speech, English gloss, Urdu gloss from the glossary where it has one);
  `word_forms` keeps each form's analysis and alternatives; `word_index` has one row per hadith
  token. Incremental: forms already analysed are skipped. On the dev library: 220,408 forms,
  83,818 lemmas, 2,184,672 index rows in about 6 minutes; 98.5% of tokens analysed; 90% of
  analysed tokens have a Lane article for their root (weak letters and hamza folded into
  `root_key`).
- API: `GET /v1/dictionary/lookup` (exact form, dictionary form, unvowelled, then stacked clitics
  stripped; analyses with alternatives, the Lane article that treats the word in full and the
  rest of the root as excerpts, related lemmas, uses in the hadith, sources and licences),
  `/dictionary/search` (Meilisearch `dictionary` index with frequency ranking, Postgres
  fallback), `/dictionary/occurrences` (paged, word marked) and `/dictionary/entries/{id}`.
  Entries from a source that is not cleared are never returned.
- Search: a `dictionary` scope on `/v1/search` and the search page.
- Web: tap any word in Arabic text (hadith, chain, Quran, duas, book pages, PDF text) to open a
  sheet with the word, dictionary form, root, part of speech, meaning, other readings, the Lane
  article, related words, sample uses and attribution; the tapped word is highlighted. Text
  selection (annotations, copy), links, buttons and Urdu text are left alone. `/dictionary`
  searches by Arabic, root or English meaning; `/dictionary/{word}` is the full entry with every
  Lane article for the root (expand on request) and all uses, twenty at a time. Sidebar link.
- Database: migration 0008 (lexicon/entry key, root key, trigram index on lemmas, `word_forms`).
- Licence register: `camel-calima-msa` (GPL v2) and `lane-lexicon` (public-domain text, Perseus
  edition CC BY-SA), with notes in `docs/data-licences.md`.
- CI installs CAMeL Tools (cached) so the real-analyser test runs there too.

Verified: 6 data tests (Lane conversion and parsing on a real excerpt of two roots, idempotent
import with source on every row, CAMeL helpers, the word index built and rebuilt incrementally
with a labelled stub analyser, and real CAMeL Tools on vowelled and cliticised words); 8 API
tests (lookup, clitic stripping, weak roots, unknown words, a lexicon hidden when its source is
not cleared, search, occurrences paging, full entries); one Playwright spec on desktop and phone
(tap a word in a hadith, Escape, selection ignored, full entry with paging, search by meaning,
Urdu not looked up). Full suite: 30 passed. CI: 224 unit and integration tests.

Not done or stubbed:

- Analyses are out of context (one reading per written form), so homographs can be wrong; the
  sheet says the analysis is automatic and lists the other readings. CAMeL's model is for Modern
  Standard Arabic, and 1.5% of hadith tokens get no analysis.
- Lisan al-Arab is not imported: no digital edition with a clear licence was found.
- The Quranic Arabic Corpus is still `pending` (terms to confirm), so Quran words use CAMeL too.
- Urdu glosses exist only where the project glossary has the word; there is no Urdu dictionary
  source yet.
- There is no keyboard path to look up a word inside the reader (tapping needs a pointer);
  keyboard users use `/dictionary` and search.
- The dictionary data is not in the offline packs.
- **Licence decision for the owner:** CAMeL's morphology data is GPL v2. Showing lemmas and
  glosses per word is fine; publishing the tables in bulk would have to be under GPL v2. Lane's
  digital edition is CC BY-SA (credit shown with every entry).

## Milestone 12: Audio (done)

Built:

- Speech pipeline (`data/importers/audio/tts.ts`, `pnpm tts`, the `tts` worker queue): a hadith's
  Arabic matn or approved Urdu/English translation is split into sentence and clause segments,
  synthesised segment by segment, joined with short pauses and encoded as MP3. Each track keeps
  every segment's time span and character range, its voice and a SHA-256 of the text, so it is
  made once and dropped automatically when the text changes. The Quran is never synthesised.
- Voices behind one interface (`@hl/ai` `TtsProvider`): Gemini speech when a key is set (cost
  logged to `ai_jobs` and held to `AI_DAILY_BUDGET`), or the eSpeak NG dev voice, labelled
  "Development voice" everywhere it plays. Production without a key has no TTS.
- API: tracks per passage with timings and text hash, the file with Range requests, reader
  requests for speech (instant for the dev voice, queued for real voices), narration upload with
  format sniffing, ffprobe length and a required licence, reviewer approval, and admin batch
  queueing. All audited; audio of an unpublished book is never served.
- Web: one player for the whole app. "Listen" on a hadith; a mini player above the bottom
  navigation (bottom corner on desktop) that keeps playing across pages; a full player with
  narrator switcher, generating speech in another language, seek, 15-second skips, previous and
  next hadith (and auto-advance), speed 0.75–2×, sleep timer (minutes or end of hadith) and
  save-for-offline (Cache API, served by the service worker with Range support). Follow-along
  highlights the segment being read in the passage. Media Session gives lock-screen and headset
  controls. Admin "Audio" page: upload, listen and approve, queue a book.
- Database: migration 0009 (voice, text hash, MIME type and size on `audio_tracks`; one synthetic
  track per passage, language, voice and text).
- CI and Docker images install ffmpeg and eSpeak NG.

Verified: 3 segmentation tests, 4 provider tests (WAV handling, eSpeak run, Gemini request
shape with a stubbed fetch), 8 API tests (no tracks, generate and cache with timings that point
into the text, Range and 416, a track dropped when its text changes, 409/202/503 paths and the
budget, hidden when the book is unpublished, upload → review → approve with audit and role
checks, admin queueing); one Playwright spec on desktop and phone (a guest plays with
follow-along, pause, speed and sleep timer; a signed-in reader has a hadith read aloud). CI: 239
unit and integration tests. Full e2e: 34 passed, 10 skipped.

Not done or stubbed:

- **No real voice is configured.** Without `TTS_API_KEY` (or `GEMINI_API_KEY`) the only voice
  is eSpeak NG, which is robotic and handles Arabic vocalisation poorly. Gemini speech is built
  and its request is tested against a stub, but it has not been called for real.
- No human narrations exist yet; the upload and review flow is ready for them.
- Uploaded narrations have no follow-along unless timings are uploaded with them (there is no
  forced alignment).
- Audio is not part of the offline book packs; tracks are saved one at a time from the player.
- Duas, ayat and PDF pages accept uploaded narration but get no synthetic speech.
- The full reader e2e and PWA offline tests failed once under parallel load and passed when re-run
  (a timing flake to fix in milestone 14).

## Milestone 13: Ask AI (done)

Built:

- Chunks (`data/importers/ai/chunks.ts`, `pnpm run import chunks`): one per hadith in Arabic and
  one per approved translation language, with citation metadata; PDF pages from milestone 10.
  Idempotent; changed text drops its stale embedding; withdrawn translations are removed.
  Approving a translation queues a refresh (`embed` worker queue).
- Embeddings (`pnpm embed`, resumable, cost logged): Gemini embeddings with a key, the labelled
  dev embeddings otherwise. HNSW cosine index from milestone 1.
- Retrieval: the library's keyword search (normalised Arabic/Urdu) plus pgvector neighbours,
  visibility enforced in SQL (published book, cleared source), reciprocal-rank fusion, rerank by
  the share of the question's words in each passage weighted by rarity, and a relevance gate so
  off-topic questions find nothing.
- Answers: up to six passages tagged [S1]…, rules (only these passages, cite every sentence, no
  ruling, show differing views), JSON output, citation validation (unknown citations removed; no
  valid citation means no answer), no model call when nothing relevant is found, cache keyed by
  question + language + scope + passages, daily budget, rate limit per session or IP.
- API: `POST /v1/ask`, history, conversation (read, delete), feedback. Follow-up questions in a
  conversation are retrieved together with the question before them.
- Web: `/ask` with the one-line disclaimer, numbered inline citations and chips that open the
  hadith or PDF page, "Passages read" with Arabic and translation, the "No source found" state,
  the no-fatwa notice for ruling questions, a labelled dev-fallback badge, helpful/not helpful,
  scope (all, hadith, PDFs), "Ask about this" from a hadith, and history in a sheet.
- Evaluation set (`data/eval/ask.json`, `pnpm ask:eval`): 14 topical questions in English,
  Arabic and Urdu with the chapters that answer them, and 3 off-topic questions.

Verified: 6 unit tests for the helpers (language detection, ruling questions, citation markers
and validation, content words); 11 API tests with a labelled stub model (invented citations
removed, the model sees only tagged passages, cache, no source without a model call, model
refusal and invalid citations, ruling flag, "about" first, dev label, 503 off and over budget,
unpublished books never cited, history, follow-ups, ownership, feedback, delete); one Playwright
spec on desktop and phone (cited answer, no source, tap through, ask about a hadith, history).
CI: 256 unit and integration tests. Full e2e: 38 passed, 10 skipped.
Evaluation with dev embeddings: 13 of 17 (all 3 off-topic questions correctly find nothing).

Not done or stubbed:

- **No real model has answered a question.** Without `GEMINI_API_KEY` the answer is the dev
  fallback: the closest passages, labelled as not an answer. The Gemini path is built and tested
  against a stub only.
- Dev embeddings match shared words only. Cross-language questions (Urdu question, Arabic or
  English text) and paraphrases fail until Gemini embeddings are generated; the evaluation misses
  (patience phrased with "teach", gratitude, sustenance, Urdu) are of that kind. Thresholds
  (`ASK_MIN_SIMILARITY`) must be tuned on real embeddings with `pnpm ask:eval`.
- No Urdu translations of hadith are imported yet, so Urdu answers rest on Arabic and English
  passages.
- Comparative views rely on the model following the rule; there is no separate check.
- Rate limiting is per session for signed-in readers and per IP for guests, not both at once.

## Milestone 14: Hardening (done)

Built:

- **Accessibility.**
  - Added an axe-core audit (`e2e/a11y.spec.ts`, WCAG 2.0/2.1/2.2 A and AA). It covers 19
    screens (reader, library, search, Quran, dictionary, Ask, duas, sources, settings, auth,
    onboarding, notifications) in the en, ur and ar locales, all three themes, and desktop and
    phone.
  - It found one rule broken on six screens: filter chips were links carrying `aria-pressed`.
    `ChipLink` and the Quran word-by-word toggle now mark the selected link with `aria-current`.
  - Keyboard path to the dictionary: select an Arabic word, then press Alt+Shift+D or the
    **Look up** button under the passage. Before this, the only way in was a tap.
- **Guest session check.** `GET /v1/session` answers 200 with `{ user | null }`, so a guest's page
  load no longer logs a failed `/v1/me` request.
- **Security headers for the web app.**
  - Content-Security-Policy (same-origin only; `object-src`, `base-uri`, `form-action` and
    `frame-ancestors` locked down), HSTS, nosniff, `X-Frame-Options: DENY`, Referrer-Policy,
    Permissions-Policy and COOP.
  - No CSP violations on the key screens, and an e2e check covers the headers.
- **Backups.**
  - The `backup` worker queue is no longer a stub. It runs nightly at 02:23 UTC: `pg_dump` in
    custom format, streamed to R2 under `backups/postgres/`, with a manifest and retention
    (`BACKUP_RETENTION_DAYS`, newest 7 always kept).
  - It refuses a `pg_dump` whose major version differs from the server's: CI showed that a
    newer client's dump fails to restore into PostgreSQL 16 (`transaction_timeout`). `PG_BIN`
    picks the client directory.
  - `pnpm backup` runs it now; `--list` and `--get` support restores. Storage gained a streaming
    `putFile`, so a large dump is never held in memory.
  - The workers image now includes the PostgreSQL 16 client, copied from `postgres:16-alpine`
    because Alpine 3.25 (today's `node:22-alpine`) no longer packages PostgreSQL 16.
- **Cloudflare Workers build.** `@opennextjs/cloudflare` with `open-next.config.ts` (R2 ISR
  cache) and `wrangler.jsonc`; `cf:build`, `cf:preview` and `cf:deploy` scripts.
- **VPS production stack.**
  - `infra/docker-compose.prod.yml`: required secrets via `${VAR:?}`, no data ports published,
    R2 instead of SeaweedFS, restart policies, Postgres tuned for 8 GB, and the web container
    moved to an optional profile.
  - `infra/Caddyfile.prod` serves the API domain with automatic TLS.
- **Screens that were missing from spec 9.6.**
  - Onboarding (`/welcome`): three one-line slides, choose a language, then reading preferences
    (#2, #8). Offered on Home until done or skipped.
  - Notifications (`/me/notifications`, #30) over the existing API, marked read on view.
- **v3 preparation.** `/.well-known/assetlinks.json` is served from `ANDROID_PACKAGE` and
  `ANDROID_CERT_SHA256` (404 until both are set).
- **CI.** A new `images` job builds the four Docker images and validates the production compose
  file. Its first run found that the workers image had not built since Alpine 3.25 (PostgreSQL 16
  dropped), and that Alpine packages no Urdu or Persian Tesseract data. Those two models are now
  fetched from upstream `tessdata_fast` 4.1.0 at a pinned tag with SHA-256 checks; Urdu matches
  Ubuntu's packaged file.
- **Docs.**
  - `docs/deployment.md`: R2, the VPS, Workers, headers, backup and restore, TWA and Capacitor.
  - `docs/acceptance.md`: the spec §13 checklist with evidence, and the 39-screen map.

Verified:

- CI: 260 unit and integration tests (storage 3 + 1 skipped, ui 10, shared 37, ai 12, db 15,
  workers 12, data 41, api 130). New: the backup job dumps, restores into a second database and
  compares rows, and prunes past retention; the `/v1/session` test; `putFile` locally and
  against SeaweedFS S3.
- Full e2e: 160 passed, 10 skipped, including 114 axe runs with zero violations.
- A real backup of the 1.5 GB dev database: 121 MB in 34 s, through the S3 path.
- The OpenNext build completes. In local workerd, pages, `/api/v1`, the OG image and the service
  worker answer 200.
- The production compose file validates and refuses to start without its secrets.
- Phone web vitals (Pixel 7 emulation, 150 ms latency and 1.6 Mbps, 4× CPU slowdown):

| Page                  | LCP         | CLS   |
| --------------------- | ----------- | ----- |
| Home                  | 1.05 s      | 0.017 |
| Library               | 1.20 s      | 0     |
| Volume contents       | 0.82 s      | 0     |
| Chapter (536 KB HTML) | 1.61 s      | 0.055 |
| Hadith en/ar          | 0.87–0.96 s | 0.029 |
| Al-Baqarah            | 1.72 s      | 0.028 |
| Search                | 0.76 s      | 0     |
| Dictionary entry      | 1.12 s      | 0.002 |
| Ask                   | 0.74 s      | 0     |

All are under the 2.5 s target. TTFB was about 150 ms throughout.

Not done or stubbed:

- **The app containers have not been run together.** The four images build in the new CI job
  (green after the fixes above), but Docker Hub answered 429 to every pull here, so a full
  `docker compose --profile app up` has not been run.
- **Nothing has been deployed.** There is no Cloudflare account or VPS in this environment. The
  Workers build was checked locally in workerd only, and the R2 ISR cache was not exercised.
- `script-src` keeps `'unsafe-inline'`, which Next's inline bootstrap needs without per-request
  nonces. Nonces would end ISR caching.
- A route-level loading screen was tried and removed: it made unknown IDs return 200 instead of 404. The splash is the installed PWA's launch screen.
- A rare hydration warning (React #418) on the Al-Kafi volume page appeared twice under heavy
  parallel load early in this milestone and not in about 1,500 later loads. The reader test now
  records the URL with any page error.

### Milestone 14 follow-up

Built or fixed:

- **The local stack now starts.** `infra/docker-compose.yml` ran the API with
  `NODE_ENV=production` and the dev `AUTH_SECRET`, which the API refuses, so
  `docker compose --profile app up` had never worked. The local file now runs in development
  mode; the production override still sets production and requires real secrets.
- **CI `stack` job.** It brings the full stack up from a clean checkout, seeds it, and checks the
  API health, the web pages and a 404, the Caddy proxy, the guest session and the workers' health.
- **The `/api/v1` proxy now works in deployed builds.** The CI stack job found that the
  browser-facing proxy forwarded to `localhost:4000` inside the web container, because Next fixes
  rewrite targets at build time. A route handler now proxies at request time with the runtime
  `API_URL`. It streams both ways, passes redirects and every Set-Cookie, forwards the visitor's
  address, and refuses `.`/`..` segments. Checked in `next start` and in workerd.
- **Signed-in accessibility audit** (`e2e/a11y-signed-in.spec.ts`): all 12 admin screens (plus
  one in Arabic) and 8 personal screens, in 3 themes (66 runs). It found the admin "review" pill
  using gold text at 2.8:1; the pill now keeps the gold border with ink text.
- **PDF reader measured:** LCP 2.34–2.43 s on the throttled phone profile, under the 2.5 s target.
  The page image is the largest paint, and the throttled link is shared with about 600 KB of
  scripts. The image now has `fetchPriority="high"`, which made no measurable difference under
  Chrome's per-request throttling.
- The e2e suite signs up about 20 accounts from one address, so run the API with
  `AUTH_RATE_LIMIT_MAX=100` for it (noted in `playwright.config.ts`).

Verified: full e2e 228 passed and 76 skipped (66 of them the desktop-only signed-in audit on the
phone profile), including 180 axe runs with zero violations. The OpenNext build completes, and
in workerd the proxy answers 200, 404 and 200 for the session, a missing hadith and a page.
