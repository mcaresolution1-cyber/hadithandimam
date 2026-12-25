# API

Fastify 5 with zod schemas. The same schemas validate requests, serialise responses and produce
the OpenAPI 3.1 document, so the docs and the typed client cannot drift from the code.

- Interactive docs: `http://localhost:4000/docs`
- OpenAPI document: `http://localhost:4000/v1/openapi.json` (committed at `packages/api-client/openapi.json`)
- Regenerate the committed spec and client types after changing a route: `pnpm api:openapi`. A test
  fails if you forget.

## Endpoints (milestone 3)

| Endpoint                                                                                      | Notes                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/books?category=&kind=&author=&century=&lang=&has_audio=&reviewed=&q=&limit=&offset=` | Published books with source credit. `lang`: has text in that language; `reviewed=true`: no translations pending review; `q`: title search (Arabic, English, Urdu, slug). |
| `GET /v1/books/{slug}`                                                                        | Volumes, sections, chapter and hadith counts, translator credits, source and licence.                                                                                    |
| `GET /v1/books/{slug}/volumes/{n}/pages/{p}?locale=`                                          | One page of a text book with prev/next and a page citation.                                                                                                              |
| `GET /v1/volumes/{id}`                                                                        | Table of contents: sections → chapters with hadith counts and first page.                                                                                                |
| `GET /v1/chapters/{id}?langs=ur,en`                                                           | Chapter with its hadith, translations and gradings; prev/next chapter.                                                                                                   |
| `GET /v1/hadith/{id}?langs=&locale=`                                                          | Isnad, matn, labelled translations, gradings, chain links, footnotes, Quran refs, source, citation, prev/next across chapters and volumes.                               |
| `GET /v1/narrators?q=&offset=&limit=`                                                         | Names as written in chains, most-cited first, folded for spelling only (not identified with persons).                                                                    |
| `GET /v1/narrators/by-name?name=&offset=&limit=`                                              | Hadith whose chain has a name (the `key` from the list), with its place in the chain.                                                                                    |
| `GET /v1/narrators/{id}`                                                                      | Biography, opinions, hadith count.                                                                                                                                       |
| `GET /v1/sources`                                                                             | Licence register for the Credits page.                                                                                                                                   |
| `GET /v1/home?date=&locale=&langs=`                                                           | Hadith of the day (same for everyone on a date), featured books. `continueReading` is filled in milestone 6.                                                             |
| `GET /v1/offline/manifest`, `GET /v1/offline/books/{slug}.json?volume=`                       | Versioned packs; the ETag is the book's `content_version`.                                                                                                               |
| `GET /v1/quran/surahs`, `/quran/surahs/{n}`, `/quran/ayahs/{verseKey}`                        | `translations=ur,en`, `translators=…`, `script=uthmani                                                                                                                   | indopak | simple`, `words=true`. |
| `GET /v1/quran/translations`                                                                  | Available Quran translations.                                                                                                                                            |
| `GET /v1/duas?category=`, `GET /v1/duas/{slug}`                                               | Duas and ziyarat.                                                                                                                                                        |

## Accounts and personal data (milestone 6)

| Endpoint                                                                                                            | Notes                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/auth/register`, `/login`                                                                                  | `client: "web"` sets the httpOnly session cookie (30 days); `client: "native"` returns a Bearer access token (15 min) and a refresh token (60 days)                         |
| `POST /v1/auth/refresh`                                                                                             | Native only; rotates the refresh token (the old one and its access token stop working)                                                                                      |
| `POST /v1/auth/logout`                                                                                              | This session, or `allDevices: true`                                                                                                                                         |
| `POST /v1/auth/verify-email`                                                                                        | `{ token }` from the email link, or `{ resend: true }` when signed in                                                                                                       |
| `POST /v1/auth/forgot-password`                                                                                     | Always 202; emails a link and a 6-digit code to real accounts                                                                                                               |
| `POST /v1/auth/otp/verify`                                                                                          | Codes last 10 minutes and lock after 5 wrong tries. For `password_reset` returns a `resetToken`                                                                             |
| `POST /v1/auth/reset-password`                                                                                      | `{ token, password }`; signs out every device                                                                                                                               |
| `GET /v1/auth/google` + `/callback`                                                                                 | Signed state plus a nonce cookie; Google accounts link to an existing account only when Google says the email is verified                                                   |
| `GET/PATCH/DELETE /v1/me`, `POST /v1/me/password`, `GET /v1/me/sessions`                                            | Profile, password, devices, account deletion                                                                                                                                |
| `/v1/me/bookmarks`, `/highlights`, `/notes`, `/collections`, `/progress`, `/history`, `/settings`, `/notifications` | Personal data. Items carry a `label` and a platform-neutral `target` (book, volume, section, chapter, page, hadith, surah, ayah, dua) for building links                    |
| `POST /v1/me/sync`                                                                                                  | Offline outbox and guest-data merge: last write wins by `updatedAt` (clamped to the server clock); deletions travel as tombstones; returns everything changed since `since` |

Security: passwords are hashed with argon2id; session, refresh and link tokens are random and
stored only as SHA-256 hashes; codes are HMAC-bound to their purpose and email. Cookie-authenticated
writes need a same-site `Origin` or the `x-hl-csrf: 1` header (Bearer requests cannot be forged by
a browser). Personal responses are `private, no-store`. Signed-in callers are rate-limited per
session, others per IP, and credential endpoints have their own tighter per-IP limit.
`requireRole(req, role)` guards role-restricted routes (reader < contributor < reviewer < admin).

Dev fallbacks: with no `SMTP_HOST`, mail is written to the API log (`[DEV MAIL - not sent]`) and
not sent. With no Google keys, `/v1/auth/google` opens a page labelled DEV FALLBACK that stands in
for Google. Neither fallback exists in production (Google returns 404 there; mail is logged with an
error).

The web app reaches the API through `/api/v1/*` on its own origin (a Next.js rewrite), so the
session cookie is first-party. For Google in production, set `API_URL` to the public URL that
reaches the API and register `${API_URL}/v1/auth/google/callback` with Google.

## Search (milestone 7)

`GET /v1/search?q=&scope=&book=&author=&grade=&lang=&phrase=&limit=&offset=`

- Scopes: `hadith`, `books` (books and chapter titles), `quran`, `pages` (text-book pages), `duas`,
  `narrators`. Default: all, grouped in that order. `limit` is per group; `offset` needs one scope.
- Arabic and Urdu are normalised the same way at index time and at query time (diacritics,
  tatweel, alef forms, ى/ي, ة/ه, Urdu letter variants). The original vowelled text is what is
  highlighted. Typo tolerance is off for Arabic-script fields, where one letter changes the word.
- `phrase=true` matches the words together, in order. `book` and `author` limit results to hadith,
  books and pages; `grade` to hadith; `lang=ur|en` to items that have that translation.
- Snippets mark matches with U+E000 … U+E001 (`marks` in the response), so no client has to parse
  HTML. Totals above 1,000 are estimates (clients show "1,000+").
- Each hit has a `target` (the same platform-neutral shape as bookmarks) to open it.
- `engine` is `meilisearch`, or `postgres` when the engine is unreachable. The fallback uses
  substring matching on the normalised columns, is unranked and is not cached.
- Only publicly visible content is indexed: the same licence rule as every content route, and
  only published or approved translations.

Indexing: `pnpm search:reindex` rebuilds every scope into a fresh index and swaps it in
atomically; `pnpm search:reindex hadith quran` rebuilds some scopes; `--book <slug>` replaces one
book's documents in place; `--settings` re-applies index settings only. The workers run the same
code on the `reindex` queue, and queue a rebuild after every import. The API uses
`MEILI_SEARCH_KEY` (a search-only key; the master key is accepted outside production only).

## Web push (milestone 8)

- `GET /v1/push/key`: the VAPID public key for `PushManager.subscribe` (`null` when push is off;
  `dev: true` for the dev fallback).
- `POST /v1/me/push` `{ endpoint, keys: { p256dh, auth } }` registers a device (https endpoints
  only; one row per endpoint, so a device that changes account moves with it). `DELETE /v1/me/push`
  `{ endpoint }` removes it. `POST /v1/me/push/test` sends a test notification to your devices.
- Producers call `notify(db, push, userId, {...})`: it stores the in-app notification
  (`/v1/me/notifications`) and pushes `{ title, body, url, tag }` to every device, deleting
  subscriptions the push service reports as gone (404/410).
- Keys: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Without them, outside
  production, a labelled dev sender logs `[DEV PUSH - not sent]` instead; in production push is
  off and in-app notifications still work.

## Contributions (milestone 9)

Signed-in readers; nothing changes in the library until a reviewer approves it.

- `POST /v1/submissions`: `kind` is `correction` (`entityType` hadith/ayah/dua/chapter/book, or
  `translation` with a translation id; `field`; `suggested`; `note`), `translation`
  (`entityType`, `entityId`, `lang` ur/en, `text`) or `book` (`title`, `author`, `url`,
  `license`). Unknown targets are 404; at most 50 pending per reader; 20 an hour.
- `GET /v1/me/submissions`: your suggestions and the reviewers' notes.
- `GET /v1/requests?status=open`: book requests, most votes first (`voted` for the signed-in
  reader). `POST /v1/requests {title, author}` creates one, or adds your vote to an open request
  with the same title. `POST|DELETE /v1/requests/{id}/vote`: one vote per reader; only open
  requests take votes.

## Admin (milestone 9)

Every route checks the role on the server (`reviewer` includes nothing below it; `admin` includes
`reviewer`). Responses are `private, no-store`. Each write adds an `audit_log` row.

| Route                                                                                                   | Role     | What                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/admin/stats`                                                                                   | reviewer | Dashboard counts, translations by language, origin and status, AI cost                                                                                                                                                                            |
| `GET /v1/admin/translations?status&lang&origin&book`                                                    | reviewer | Review queue with the Arabic beside each draft; keyset paging (`before`)                                                                                                                                                                          |
| `POST /v1/admin/translations/{id}/review {action, text?}`                                               | reviewer | Approve (optionally edited) or reject. Published translations are refused (409); dev-fallback placeholders need a written text                                                                                                                    |
| `GET /v1/admin/submissions`, `POST …/{id}/decision {action, note?, text?}`                              | reviewer | Approved translations go live as community translations credited to the contributor; approved fixes to machine or community translations are applied; Arabic and other corrections are marked accepted for an editor. The contributor is notified |
| `PATCH /v1/admin/requests/{id} {status}`                                                                | reviewer | open, planned, added, declined                                                                                                                                                                                                                    |
| `GET /v1/admin/glossary`, `PUT /v1/admin/glossary`, `DELETE …/{id}`                                     | reviewer | Glossary used in translation prompts                                                                                                                                                                                                              |
| `POST /v1/admin/translate {lang, book?, limit, mode}`, `GET /v1/admin/ai-jobs`                          | admin    | Queue machine translation (direct or Batch API); runs with token cost                                                                                                                                                                             |
| `GET /v1/admin/sync-diffs`, `POST …/{id}/decision`, `POST /v1/admin/sync`                               | admin    | Monthly Thaqalayn sync differences; applied only on approval (409 if the row changed since)                                                                                                                                                       |
| `GET /v1/admin/sources`, `PATCH /v1/admin/sources/{id}`                                                 | admin    | Licence register: licence, attribution, permission, commercial use                                                                                                                                                                                |
| `GET /v1/admin/books`, `PATCH /v1/admin/books/{id} {status, license}`                                   | admin    | Publishing. The database refuses to publish without a cleared source and a licence; that refusal comes back as 409 with its reason                                                                                                                |
| `PUT /v1/admin/books/{id}/cover` (multipart: `file`, `permission`), `DELETE /v1/admin/books/{id}/cover` | admin    | Book covers: JPEG, PNG or WebP up to 5 MB, with a note of where the image came from and who allowed its use (kept on the book and in the audit log). Served at `GET /v1/covers/{name}`, public once the book is published                         |
| `GET /v1/admin/users?q`, `PATCH /v1/admin/users/{id} {role, disabled}`                                  | admin    | Roles; disabling ends every session; nobody changes their own account                                                                                                                                                                             |
| `GET /v1/admin/audit`                                                                                   | admin    | Who changed what                                                                                                                                                                                                                                  |

Approvals that change searchable text queue a reindex of that book (`reindex` queue). Without a
job queue (`REDIS_URL`), routes that need workers answer 503.

Translations now carry `reviewedBy: { name, at }` for approved machine and community
translations (reviewer credit, spec §7.5).

## PDFs and OCR (milestone 10)

PDF routes are registered only when object storage is configured (S3/R2, or `STORAGE_DIR` in
development). A PDF is visible when its book is visible and its ingestion reached `review` or
`indexed`.

- `GET /v1/pdfs?lang=`: every visible PDF with its book, volume, pages, licence, whether it has a
  text layer, and `status` (`review` while some OCR pages are unchecked).
- `GET /v1/pdfs/{id}`: book, volume, page count, language, edition, publisher, translator,
  licence and attribution, source, `hasTextLayer`, and OCR counts (`reviewedPages`,
  `unreviewedPages`, `engine`).
- `GET /v1/pdfs/{id}/pages/{n}`: `pageId` (bookmarks and progress use entity type `pdf_page`),
  image and thumbnail URLs, the page text with its trust badge (`text-layer`, `ocr-reviewed`,
  `ocr-unreviewed`), engine, confidence, `doubtfulLines` (OCR lines under 60%), translations and
  a citation. `…/image` and `…/thumb` are JPEGs; `GET /v1/pdfs/{id}/file` is the original.
- `GET /v1/pdfs/{id}/search?q`: pages matching the normalised query, with snippets (`\uE000` and
  `\uE001` mark matches).
- `POST /v1/pdfs/{id}/pages/{n}/translate {lang: ur|en}` (signed in, 30 an hour): returns the
  cached translation (200) or makes one (201). Machine translations are stored `pending` and shown
  with the amber badge until a reviewer approves them. 503 when no AI provider is configured or
  `AI_DAILY_BUDGET` (USD per day, shared with Ask) is spent.
- `POST /v1/submissions/pdf` (multipart; signed in, 5 an hour, 5 pending): `file`, `title`,
  `language`, `permission` (required: who holds the rights and what they allow), `author`,
  `license`, `url`, `note`. The file is stored privately; nothing is published.
- Search: page hits from PDFs come back with `kind: "pdf_page"` and `target.pdf`.

| Route                                                       | Role     | What                                                                                                                      |
| ----------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/admin/pdfs?status`                                 | reviewer | Ingestion monitor: status, log, pages to review, mean confidence                                                          |
| `POST /v1/admin/pdfs` (multipart)                           | admin    | Upload for `bookId`, or create a draft book from `titleAr` + `sourceId`; queues extraction and OCR                        |
| `POST /v1/admin/pdfs/{id}/reingest`                         | admin    | Run again; pages a reviewer has corrected keep their text                                                                 |
| `GET /v1/admin/ocr-review?pdf&below&limit`                  | reviewer | Unreviewed OCR pages, least confident first, with line confidences                                                        |
| `POST /v1/admin/ocr-review/{id} {action, text?}`            | reviewer | Approve (optionally corrected) or reject; rejected pages leave search and Ask. The PDF becomes `indexed` when none remain |
| `POST /v1/admin/sources`                                    | admin    | Add a licence-register entry; `cleared` needs a licence                                                                   |
| `POST /v1/admin/submissions/{id}/decision {sourceId}` (PDF) | admin    | Approving a PDF submission creates a draft book under that source and starts OCR                                          |

Uploads over `PDF_UPLOAD_MAX_MB` answer 413 (`too_large`).

## Dictionary (milestone 11)

- `GET /v1/dictionary/lookup?word`: one Arabic word as it appears in the text. Matched by its
  exact vowelled form, then the dictionary form, then without vowels, then with clitics stripped
  (`via`: `form`, `norm`, `clitics` or `none`). A Latin word ("ilm", "kitaab") is matched by
  transliteration (`via: translit`). Returns up to four `analyses` (lemma, root with
  `#` for a weak letter or hamza, part of speech, pattern, English and Urdu gloss, number,
  gender and pattern of the exact form when it was analysed as written, frequency), `lexicon` (Lane articles for the root; the article that treats this word is
  `match: true` and complete, the others are excerpts with `truncated: true`), `related` (other
  lemmas from the root), `occurrences` (count and three samples), and `sources` with licence and
  attribution. Arabic runs in lexicon text sit between U+E002 and U+E003; the looked-up word in a
  snippet between U+E000 and U+E001. An unknown word is a 200 with empty lists.
- `GET /v1/dictionary/search?q&limit&offset`: lemmas by Arabic (vowels optional), root,
  English/Urdu meaning or Latin transliteration, most frequent first among equal matches.
  Exact transliterations come first, spelling variants forgiven (ʿilm / 'ilm / ilm / ilmun,
  salah / salaah / salat, tawhid / tawheed / tauhid, kitab / kitaab), and so do the Arabic words
  of the Ask glossary ("namaz" → صلاة). English meanings match from a word start ("ilm" never
  finds "film"), and short words get no typo tolerance ("salah" never finds "salary"). Each hit
  has `root` for grouping (Lane's roots where Lane has the root, e.g. "صلو / صلي"). Meilisearch
  `dictionary` index, or Postgres when it is down.
- `glossUrModel` on an analysis names the model that machine-translated `glossUr` (null when
  there is none); the word page labels such glosses.
- `GET /v1/dictionary/occurrences?lemma&offset&limit`: hadith that use a lemma, in library order,
  each once with the word marked.
- `GET /v1/dictionary/entries/{id}`: one lexicon article in full with its source.

Entries from a source that is not cleared (or non-commercial while
`ALLOW_NONCOMMERCIAL_SOURCES` is off) are never returned; occurrences follow the usual book rule.

## Audio (milestone 12)

- `GET /v1/audio/{entityType}/{id}?lang` (`hadith`, `dua`, `ayah`, `book_page`): approved tracks,
  human narrations first. Each has `narrator`, `kind` (`human` or `tts`), `voice`, `dev` (the
  eSpeak NG development voice, which must be labelled), `durationS`, `mime`, `url`, `licence`
  and `timings`: segments with `startMs`/`endMs` and, for synthetic speech, `from`/`to` character
  offsets into the passage. `textHash` is the SHA-256 of the passage read (trimmed); the client
  finds the paragraph with that text to highlight along. A synthetic track is listed only while
  its hash matches the current text, so a corrected passage never plays stale audio. `tts` says
  whether speech can be made and for which languages (approved text and no current track).
- `GET /v1/audio/tracks/{id}/file`: the audio, with `Range` support (206, 416) and a year-long
  immutable cache (the key carries a content hash).
- `POST /v1/audio/hadith/{id}/tts {lang}` (guests 12/hour per address, signed in 30/hour;
  generated files are cached per passage, language, voice and text hash): returns the track (201) when it
  exists or the voice is the instant dev voice; otherwise queues it for the workers (202) and
  the client polls the list. 409 without approved text in that language; 503 when TTS is off or
  the daily AI budget (`AI_DAILY_BUDGET`, shared with page translation and Ask) is spent. The
  Quran is never synthesised.
- Web player: every request has a timeout (list 12 s, generation 45 s, first sound 15 s) and
  every path ends playing, reading with the device's voice, or in an error with Retry. With no
  track it generates one at once (guests too); when the server cannot, the browser's Web Speech
  voice reads the text in a language the device has a voice for. On ayahs the device voice reads
  only the translation: the Arabic is recited by humans (uploaded tracks) or not at all.
- `GET /v1/admin/audio?status&kind` (reviewer), `GET /v1/admin/audio/{id}/file` (reviewer, any
  status), `POST /v1/admin/audio` (contributor; multipart `file`, `entityType`, `entityId`,
  `lang`, `narratorName`, `license` required, optional `timings` JSON; the format is checked by
  its bytes and the length read with ffprobe; it waits as `pending`), `POST
/v1/admin/audio/{id}/decision {action: approve|reject}` (reviewer), `POST /v1/admin/tts {lang,
book | ids, limit}` (admin; queues a batch, 503 without workers). Every change is audited.

Providers (`TTS_PROVIDER`): `gemini` (Gemini speech; `TTS_API_KEY` or `GEMINI_API_KEY`,
`TTS_MODEL`), `espeak`, `dev` (eSpeak NG outside production, off in production) and `off`.

## Ask (milestone 13)

- `POST /v1/ask {question, conversationId?, scope?: all|hadith|pdf, about?: "hadith:{id}"}`
  (guests allowed; `ASK_RATE_LIMIT` an hour per session or IP). Pipeline: detect the language
  (Arabic, Urdu or English by script and letters); retrieve with the library's keyword search
  (content words only, normalised Arabic/Urdu; once with the question's words and once each with
  the same concepts in English and Arabic from the glossary in `packages/shared/src/ask.ts`, so
  "نماز کی اہمیت" or "importance of salah" reach texts that say "prayer" and "الصلاة") and pgvector
  nearest neighbours over `chunks`
  (hadith in Arabic and their approved translations, PDF pages), keep only chunks of published,
  cleared books, fuse by reciprocal rank and rerank by how much of the question (weighted by word
  rarity) each passage contains; a passage counts when that share reaches `ASK_MIN_COVERAGE` or
  its similarity reaches `ASK_MIN_SIMILARITY` (real embeddings only). Up to six passages, tagged
  `[S1]`…, go to the model with rules: only these passages, cite every sentence, no ruling, show
  differing views. Citations of anything not retrieved are removed; no passage, a model that says
  it cannot answer, or no valid citation left gives `noSource: true` and no answer. The model is
  not called when nothing relevant is found. `ruling` marks questions asking for a ruling (the
  client shows the no-fatwa notice). Answers are cached by the normalised question, its
  language, scope and the passages retrieved, so a change to the library gives a fresh answer.
  Cost goes to `ai_jobs` (kind `ask`) and counts toward `AI_DAILY_BUDGET` (503 when spent).
  Without an AI key (`dev: true`), the answer is extractive and labelled: for each of the top
  three passages, its sentence that best matches the question, quoted verbatim with its `[Sn]`;
  nothing is generated, and these answers are not cached. Retrieval does not depend on the
  chunks either: hits with no chunk (chunks or embeddings not built on that server) are read
  straight from the hadith and their approved translations (`chunkId: 0`), term weights become
  equal, and a failing embedding call leaves the keyword half working. So Ask finds sources
  whenever search does.
- `GET /v1/ask/history` (signed in), `GET /v1/ask/conversations/{id}`, `DELETE
/v1/ask/conversations/{id}` (owner only), `POST /v1/ask/{id}/feedback {value: 1|-1|0}`.

## Rules every content route follows

- **Only licensed content is served.** A book is visible when it is `published`, its source is
  `cleared`, it or its source has a licence, and either the source allows commercial use or
  `ALLOW_NONCOMMERCIAL_SOURCES=true`. A hidden book's volumes, chapters, hadith, pages and packs
  are 404 too. Duas need a cleared source.
- **Translations are labelled.** Each carries `origin`, `reviewStatus` and a `label`
  (published, community, machine · pending review, machine · reviewed). Rejected ones are never
  served. Approved come before pending, so a client can show the first one.
- **Every content response credits its source** (name, licence, attribution, terms URL), and
  hadith and pages carry a formatted citation in the requested locale.
- **Quran text is served exactly as stored** (Tanzil's licence allows verbatim copies only).

## HTTP behaviour

- `ETag` on every response (weak, from the body; offline packs use the content version) and `304`
  for `If-None-Match`.
- Public reads: `Cache-Control: public, max-age=300, s-maxage=3600, stale-while-revalidate=86400`
  (Quran text longer, offline packs a day in browsers and a week at the CDN).
- Rate limit per IP: `RATE_LIMIT_MAX` requests a minute (default 300), shared through Redis,
  with `x-ratelimit-*` headers. `/health` is exempt. Per-user limits come with accounts (milestone 6).
- CORS for `WEB_URL` plus `CORS_ORIGINS`; security headers from helmet.
- Errors always look like `{ "error": { "code", "message", "details"?, "requestId" } }`;
  `x-request-id` is echoed or generated.

## Typed client

```ts
import { createApiClient, unwrap } from '@hl/api-client';

const api = createApiClient({ baseUrl: process.env.NEXT_PUBLIC_API_URL! });
const hadith = await unwrap(
  api.GET('/v1/hadith/{id}', { params: { path: { id: 1447 }, query: { langs: 'ur,en' } } }),
);
```

Paths, parameters and response bodies are type-checked. `unwrap` throws `ApiRequestError`
(status and error body) on any error status.

## Measured on the full dev library

Medians on the dev stack with 26,154 hadith: the largest chapter (352 hadith with two
languages) 39 ms; a hadith 12–16 ms; Al-Kafi's book page 79 ms; Surah al-Baqarah with two
translations 44 ms; a text-book page 6 ms; Al-Kafi volume 1 offline pack (7 MB) 250 ms, and
6 ms for a `304`.
