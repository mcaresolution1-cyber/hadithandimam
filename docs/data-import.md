# Data import

Importers live in `data/importers/` and are run once per source; the live site never calls these
sources. Downloads land in `data/raw/<source>/` (gitignored) with SHA-256 checksums in
`manifest.json`, and are reused on later runs unless `--refresh` is passed. Every run is recorded
in `import_jobs` (status, stats, log), and the source's `imported_at` and `checksum` are updated.

```bash
pnpm db:migrate && pnpm db:seed           # licence register must exist first
pnpm run import thaqalayn --book al-kafi --volume 1
pnpm run import thaqalayn                 # all 27 volumes
pnpm run import quran                     # tanzil, then fawaz-quran
pnpm run import bookscollection           # all 54 books (git clone into data/raw)
pnpm run import all
pnpm seed:dev                             # fixture book + a small real subset (needs network)
```

The `import` worker queue runs the same code: enqueue `{ kind, args }`, e.g. `{ kind: 'thaqalayn', args: { book: 'al-kafi' } }`.

Node's built-in `fetch` only uses `HTTPS_PROXY` with `NODE_USE_ENV_PROXY=1`, which the import
script and the workers' `start` script set.

## Full import (measured on the dev stack)

| Source          | Result                                                                                                                            | Time   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Thaqalayn       | 19 books, 27 volumes, 6,831 chapters, 26,154 hadith, 26,151 English translations, 16,452 gradings (4 graders), 61,182 isnad links | ~100 s |
| Tanzil          | 114 surahs, 6,236 ayahs (Uthmani + simple)                                                                                        | ~3 s   |
| fawazahmed0     | Indo-Pak text for all ayahs; 3 Urdu + 2 English translations (31,180 rows)                                                        | ~10 s  |
| BooksCollection | 54 books, 96 volumes, 6,984 chapters, 36,294 pages                                                                                | ~55 s  |

Running `pnpm run import all` a second time leaves every row count unchanged.

## How each source maps to the schema

**Thaqalayn** (`api.thaqalayn.com`). Each API "book" is one volume; `thaqalayn-meta.ts` groups
volumes into books (Al-Kafi 1–8, Uyun 1–2) and adds Arabic titles and categories. Arabic and
English rows are paired by number within a chapter; Arabic is the canonical `hadith` row and English
goes to `translations` with the translator's name, `origin = published`. Gradings
("Grader: grade - Work (ref)") go to `graders`/`gradings`; a grade gets a standard code only when
its first word is one of the six grades (others such as "لم يخرجه" keep their Arabic text with no
code). Chapters are numbered by position because Thaqalayn numbers repeat within a section; the
original number and the thaqalayn.net path are kept in `external_ids`.

- 9 rows with empty content and 12 English rows with no Arabic partner are skipped and counted.
- French rows (Nahj al-Balagha) are not imported yet.
- Thaqalayn's API serves 26,154 Arabic hadith today; the spec's "38k+" figure is not what the API returns.

**Isnad/matn split** is heuristic (the source does not mark it): the chain ends at the first
honorific "(عليه السلام)", "(صلى الله عليه وآله)" etc. after at least one "عن". About 92% of
Al-Kafi vol. 1 splits; the rest keep the whole text as matn with `isnad_ar = null`
(`source_ref.isnadSplit` says which). Narrator names in `isnad_links` are raw strings; resolving
them to `narrators` is later work.

**Tanzil** gives the canonical Uthmani text, stored byte-for-byte (licence: verbatim copies only),
plus the simple text and surah metadata. `text_norm` is derived for search only.

**fawazahmed0/quran-api** supplies Indo-Pak script (`ayahs.text_indopak`) and translations:
Urdu by Syed Zeeshan Haider Jawadi, Muhammad Hussain Najafi and Ahmed Ali; English by Ali Quli
Qarai and Muhammad Sarwar. Use `--editions` to choose others.

**BooksCollection** is cloned with git. `##` lines start chapters and `PAGE_SEPARATOR` splits
pages. One section per volume. `bookscollection-meta.ts` gives every book a Latin slug, English
title and category; second editions of Thaqalayn books get a `-text` suffix (e.g. `al-kafi-text`).

## PDF ingestion (milestone 10)

`data/importers/pdf/` turns a PDF into page images, page text, search documents and Ask chunks.
It needs poppler (`pdfinfo`, `pdftotext`, `pdftoppm`) and Tesseract 5 with `ara`, `urd` and `fas`
data (`apt-get install poppler-utils tesseract-ocr tesseract-ocr-ara tesseract-ocr-urd
tesseract-ocr-fas`; the workers image installs them).

1. **Register**: the file is checked (`%PDF-`), stored at `pdf-src/<sha256>.pdf` and deduplicated
   per book.
2. **Text layer**: `pdftotext` per page. A layer counts when half the pages have 30+ letters, and
   it is trusted only if OCR of the two fullest pages agrees with it (token overlap at least
   0.75). Arabic text layers are often garbled (presentation forms, broken word order), and such a
   layer is replaced by OCR.
3. **OCR**: pages are rendered at 300 dpi and read with `tesseract --psm 6` (`ar` → `ara`, `ur` →
   `urd+ara`, `fa` → `fas+ara`). Lines of stray diacritics are dropped by height. Each line keeps
   its confidence.
4. **Store**: a 150 dpi display JPEG and a thumbnail per page. Text-layer pages are approved;
   OCR pages wait for review.
5. **Index**: running heads and page numbers are stripped, the text is normalised for search,
   one Ask chunk is written per page with its citation, and the `pages` index is updated. The
   PDF ends in `review` while any page is below `OCR_REVIEW_THRESHOLD` (default 0.85), else
   `indexed`.

Re-running never overwrites a page a reviewer corrected. Progress and errors are written to the
PDF's log (shown in the admin).

```bash
pnpm run import pdf-fixtures   # two 2-page test PDFs of Al-Kafi vol. 1 (also part of seed:dev)
node data/scripts/make-pdf-fixtures.cjs   # regenerate them (Chromium + Amiri)
```

The fixtures are typeset from the Thaqalayn fixture rows (CC BY 4.0): one scan (image only) and
one with a text layer. The book is marked as a test fixture.

## Known limitations

- **Page numbers in text books are file-sequence numbers** (page 1 = the first block of the file).
  The files have no consistent printed page numbers, so citations say "page N of this edition's
  text", not the printed page. Some files start mid-book (e.g. front matter numbered from 3).
- **Authors from text books** are read from the title page and include honorifics; the same person
  can appear more than once. Merging and translating authors is an admin task (milestone 9).
- **Urdu surah names** are not in any cleared source and are left empty.
- **Duas and ziyarat** have no cleared source yet, so nothing is imported for them.
- **OCR quality**: Tesseract reads clean modern Naskh well (about 0.6–0.9 confidence on the
  fixtures) but struggles with dense vowel marks, Nastaliq and old lithographs. Every OCR page is
  marked unreviewed until a reviewer approves it.
