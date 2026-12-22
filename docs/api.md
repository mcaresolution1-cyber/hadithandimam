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
| `GET /v1/narrators/{id}`                                                                      | Biography, opinions, hadith count.                                                                                                                                       |
| `GET /v1/sources`                                                                             | Licence register for the Credits page.                                                                                                                                   |
| `GET /v1/home?date=&locale=&langs=`                                                           | Hadith of the day (same for everyone on a date), featured books. `continueReading` is filled in milestone 6.                                                             |
| `GET /v1/offline/manifest`, `GET /v1/offline/books/{slug}.json?volume=`                       | Versioned packs; the ETag is the book's `content_version`.                                                                                                               |
| `GET /v1/quran/surahs`, `/quran/surahs/{n}`, `/quran/ayahs/{verseKey}`                        | `translations=ur,en`, `translators=…`, `script=uthmani                                                                                                                   | indopak | simple`, `words=true`. |
| `GET /v1/quran/translations`                                                                  | Available Quran translations.                                                                                                                                            |
| `GET /v1/duas?category=`, `GET /v1/duas/{slug}`                                               | Duas and ziyarat.                                                                                                                                                        |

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
