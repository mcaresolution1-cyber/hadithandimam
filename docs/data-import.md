# Data import

Importers live in `data/importers/` and are run once per source; the live site never calls these
sources. Downloads land in `data/raw/<source>/` (gitignored) with SHA-256 checksums in
`manifest.json`, and are reused on later runs unless `--refresh` is passed. Every run is recorded
in `import_jobs` (status, stats, log), and the source's `imported_at` and `checksum` are updated.

```bash
pnpm db:migrate && pnpm db:seed           # licence register must exist first
pnpm run import thaqalayn --book al-kafi --volume 1
pnpm run import thaqalayn                 # all 27 volumes
pnpm run import thaqalayn-net             # 5 more Thaqalayn books (13 volumes) via thaqalayn-api.net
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
| thaqalayn.net   | 5 books, 13 volumes, 1,311 chapters, 14,337 hadith, 14,337 English translations, 16,787 gradings (5 graders)                      | ~25 s  |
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
- Thaqalayn's API serves 26,154 Arabic hadith today. With the five thaqalayn.net books below the
  library holds 40,491, above the spec's "38k+".

**thaqalayn.net books** (`thaqalayn-net.ts`). thaqalayn.net publishes five books that
`api.thaqalayn.com` does not serve: Man La Yahduruhu al-Faqih (5 volumes), Tahdhib al-Ahkam (5),
Kamal al-Din, Al-Imama wa'l-Tabsira and Fadail al-Ashhur al-Thalatha. They are fetched from
ThaqalaynAPI (`thaqalayn-api.net/api/v2/<bookId>`, one flat list per volume) and stored as
Thaqalayn content (source `thaqalayn`), each hadith linked to its thaqalayn.net page in
`source_ref.url` and each translation credited to its translator. Rows are grouped by section
(`categoryId`) and chapter (`chapterInCategoryId`); hadith are numbered by their order in the
chapter, because the hadith number in the thaqalayn.net URL repeats for different narrations in
25 places in Kamal al-Din. Gradings come from `gradingsFull` (grader, grade, English grade,
reference), falling back to the three single-grade fields; a qualified grade such as "صحيح ظاهراً"
keeps the source's English ("apparently authentic"). These texts are fully vowelled and the
isnad heuristic rarely splits them, so most keep the whole text as matn.

BooksCollection also has Arabic-only editions of Faqih, Tahdhib and Kamal al-Din. As for the other
books both sources provide, Thaqalayn's edition takes the plain slug and the text edition is
`<slug>-text`; the importer moves an existing text edition aside the first time it runs.

Rewayaat (`github.com/rewayaat/rewayaat`, code Apache-2.0) was checked as a source: its corpus
is derived from Thaqalayn and holds nothing these two importers do not.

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

## Names in every script and Urdu content

`pnpm run import names` (also part of `all`; idempotent, fills only empty fields):

- **Urdu book titles**: the Arabic title in Urdu spelling (ي→ی, ك→ک, ه→ہ, ة→ۃ). A title is a
  proper name, so only the script changes.
- **Author names in Arabic, English and Urdu**: Thaqalayn stores English names, BooksCollection
  and the PDFs Arabic ones. `data/importers/names.ts` holds the standard name of each scholar in
  the library (curated reference data, one row per person, matched on the stored name); the Urdu
  name is the Arabic in Urdu spelling. Names it cannot match are listed in the output.
- Section and chapter titles are phrases, not names: they need translation, so none is made up.
  The Urdu UI shows the Arabic title where the source has one, otherwise the English.

Urdu hadith text: none of the imported sources has an Urdu hadith translation (Thaqalayn offers
English and some French; the Quran has three Urdu translations from fawazahmed0/quran-api).
Urdu therefore comes from the translation pipeline:

```bash
pnpm translate:ur --book al-kafi --limit 500        # resumable; skips hadith already done
pnpm translate:ur --book al-kafi --batch            # Gemini Batch API, about half the price
pnpm translate --collect                            # store finished batches
```

It needs `GEMINI_API_KEY`, uses the glossary for terms, names and honorifics, and stores
results as "Machine translated · pending review" for the review queue. Without a key it stores
labelled `dev-fallback` placeholders only; readers never see those (the API drops them), and an
Urdu reader sees the English translation under a "Urdu translation coming soon" note instead.

## Duas and ziyarat

`pnpm run import duas` (also part of `all`, after `bookscollection`): the Miftah al-Jinan
appendix printed with Zad al-Maad (ʿAllama Majlisi; BooksCollection, MIT) becomes the duas
collection. The appendix is cut at its own headings (a chapter row spans whole pages, so two
prayers sharing a page would otherwise bleed into each other). A heading that names a dua,
munajat, taʿqib or ziyara is kept; commentary (شرح), remedies and khatm instructions are not.
The text is the book's, verbatim, one segment per paragraph, with the book page it starts on.
English titles exist only for well-known duas (standard names, matched on the Arabic title in
`data/importers/duas.ts`); others show the Arabic. Measured: 46 duas (all fifteen Munajat, the
Jawshan al-Kabir and al-Saghir, al-Sabah, al-Simat, al-Mujir, al-ʿAdila…) and 12 ziyarat.
Re-running updates entries in place by slug. Translations go through the review queue like
hadith; none is stored yet.

## Narrators

Chains are split into names (`isnad_links.raw_name_ar`) on import, but no openly licensed rijal
database is in the library, so no name is linked to a narrator record. `/v1/narrators` lists the
names as written, folded for spelling only (`chainNameKey` in `@hl/shared`), and the web
directory says they are not identified with persons. Linking names to people needs a rijal
source with a licence that allows it, plus review.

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

## Dictionary (milestone 11)

Two parts, both offline: the live site only reads the tables they fill.

- **Lane's Lexicon** (`pnpm run import lane`): clones `laneslexicon/xml` (the Perseus TEI edition
  with the Lane's Lexicon project's corrections) into `data/raw/lane` and stores every entry
  (`entryFree`) under its root, in article order: 44,820 entries, 4,999 roots, about 25 s. Lane
  writes Arabic in his own Buckwalter variant; `laneToArabic` converts it (including the `^`, `_`
  and `@` hamza and madda marks), and Arabic runs in the definitions are kept between U+E002 and
  U+E003 so the reader can set them as Arabic.
- **Word index** (`pnpm run import word-index`): every distinct Arabic word form in the hadith and
  the Quran goes once through CAMeL Tools (`calima-msa-r13` morphology with its MLE
  disambiguator, out of context). The best analysis gives a lemma (stored as a `camel` dictionary
  entry with root, part of speech, pattern and English gloss; Urdu glosses come from the project
  glossary where it has the word), stored in `word_forms` with up to three alternatives. Then
  `word_index` gets one row per hadith token. Runs are incremental: forms already analysed are not
  sent again, so a new book only analyses its new words. `--book <slug>` rebuilds one book.
  `pnpm run import dictionary` runs both.

CAMeL Tools is Python. Set it up once with `bash data/python/setup.sh` (a virtualenv in
`data/.venv`, about 125 MB of data in `data/raw/camel`); `CAMEL_PYTHON` and `CAMELTOOLS_DATA`
override the paths. `seed:dev` skips the dictionary with a warning when it is missing. Run these
imports from a machine with the repository (they write to the database); the workers image does
not include Python.

Measured on the dev library: 220,408 distinct forms (26,154 hadith and 6,236 ayahs, 2.29 million
tokens) analysed in about 5 minutes; 83,818 lemmas; 2,184,672 index rows; 8,567 forms (1.5% of
tokens) had no analysis. Roots link CAMeL to Lane through `root_key` (weak letters and hamza
folded): 2,493 of 3,088 CAMeL roots, covering 90% of analysed tokens, have a Lane article. Table
sizes: `word_index` 192 MB, `word_forms` 134 MB, `dictionary_entries` 54 MB.

### Transliteration and Urdu glosses

- `pnpm run import dictionary-translit` (also run by `import dictionary`): Latin forms of every
  CAMeL lemma from its vowels (`عِلْم` → `ilm`, `صَلاة` → `salah salat`, `مُحَمَّد` →
  `muhammad`), in `dictionary_entries.translit`. Deterministic, about 2 seconds; reindex search
  afterwards.
- `pnpm gloss:ur [--limit n] [--max-usd 1]`: Urdu glosses, machine-translated from the English
  gloss with the lemma for context, most-used words first, each checked to be Urdu script and
  short. It needs `GEMINI_API_KEY` and writes nothing without it (no placeholders); the model is
  stored in `gloss_ur_model` and the word page says "Machine translated". No licensed
  Arabic–Urdu lexicon is in the library, so there is no other source. Until it runs, an Urdu
  reader sees the English meaning under "Urdu meaning coming soon".

## Speech (milestone 12)

```bash
pnpm tts --lang ar --book al-kafi --limit 50   # or --ids 100,101
```

Reads a hadith's Arabic matn (or the first approved Urdu or English translation), splits it at
sentence and clause marks (`speechSegments` in `@hl/shared`, at most about 220 characters a
segment), synthesises each segment, joins them with 350 ms of silence and encodes mono 64 kbit/s
MP3 with ffmpeg. The track stores each segment's time span and character range, the voice and a
SHA-256 of the text. It is idempotent: the same text and voice is never made twice, and edited
text gets a new track (the old one stops being listed). Files go to
`audio/tts/hadith/{id}/{lang}-{voice}-{hash}.mp3` in object storage. Real voices log cost to
`ai_jobs` (kind `tts`); the dev voice is free and not logged.

Without a TTS key the voice is eSpeak NG (`apt install espeak-ng`), labelled "Dev voice" in the
player. It is robotic, and its Arabic ignores much of the vocalisation. It is there so the player,
timings and caching can be built and tested, not for listeners.

Human narrations are uploaded in the admin (Audio) and need a reviewer's approval and a licence
line with the narrator's permission.

## Ask chunks and embeddings (milestone 13)

```bash
pnpm run import chunks     # one chunk per hadith (Arabic) and per approved translation
pnpm embed                 # embed what has no embedding (or one from another model)
pnpm ask:eval              # retrieval check against data/eval/ask.json
```

Chunks carry citation metadata (book, volume, chapter, hadith number, link); PDF pages are
chunked by the PDF pipeline. Rebuilding is idempotent: unchanged text keeps its embedding, so
`pnpm embed` redoes only what changed. Approving a translation queues a refresh. Measured on the
dev stack: 52,305 hadith chunks built in 15 s; dev embeddings for all of them in 4.5 minutes.
With `GEMINI_API_KEY` the embeddings are Gemini's (768 dimensions, `EMBEDDING_DIM`; about
$1–3 for the library at current prices, logged to `ai_jobs`). Without it they are the labelled
dev embeddings, hashed words, which match shared words only.

`data/eval/ask.json` holds questions written for this project, each with the chapter titles (as
imported) whose hadith answer it, plus off-topic questions that must find nothing.

## Known limitations

- **Page numbers in text books are file-sequence numbers** (page 1 = the first block of the file).
  The files have no consistent printed page numbers, so citations say "page N of this edition's
  text", not the printed page. Some files start mid-book (e.g. front matter numbered from 3).
- **Authors from text books** are read from the title page and include honorifics; the same person
  can appear more than once. Merging and translating authors is an admin task (milestone 9).
- **Urdu surah names** are not in any cleared source and are left empty.
- **Duas and ziyarat** have no cleared source yet, so nothing is imported for them.
- **Dictionary analyses are out of context.** Each form gets CAMeL's most likely reading on its
  own, so homographs can be wrong (عَلِمَ "he knew" and عَلَمٌ "flag" share a spelling without
  vowels; vowelled text helps). The reader labels the analysis as automatic and lists the other
  readings. CAMeL's model is for Modern Standard Arabic, so classical words are sometimes missed.
- **Lisan al-Arab is not imported.** No digital edition with a clear licence was found (OpenITI's
  text is CC BY-NC-SA and its provenance per edition is unclear), so only Lane is shown.
- **OCR quality**: Tesseract reads clean modern Naskh well (about 0.6–0.9 confidence on the
  fixtures) but struggles with dense vowel marks, Nastaliq and old lithographs. Every OCR page is
  marked unreviewed until a reviewer approves it.

## Text hygiene

`pnpm run import tidy-text` (also part of `import all`) closes the space some sources leave
before the apostrophe of an English possessive or contraction: "Allah ’s Decision" →
"Allah’s Decision", "one 's" → "one's". Opening quotes (“says ’God is…”) and ʿayn marks
(“ibn ’Isma‘il”) are left alone: the letters after the mark must be a contraction ending. The
Thaqalayn importer runs new titles and translations through the same `tidyApostrophes`
(`@hl/shared`). Only rows whose text changes are written; a second run changes nothing. On the
local database it fixed 7 chapter titles and 7 translations. Reindex search afterwards.
