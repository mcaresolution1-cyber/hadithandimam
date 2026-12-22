# Importer test fixtures

Small excerpts of the real downloads, laid out like `data/raw/` so the importers read them
as cached files (tests set `RAW_DIR` here and never touch the network).

- `thaqalayn/` — Thaqalayn (CC BY 4.0): `books.json` limited to ids 1 and 32; `book-1.json` is
  2 sections × 2 chapters × 6 rows of Al-Kafi vol. 1; `book-32.json` is 9 rows of Nahj al-Balagha
  (Arabic, English and French). **Two deliberate edits** reproduce real edge cases found in the
  full data: the second chapter of the first section repeats the first chapter's number, and one
  Arabic row has `content: null`.
- `tanzil/` — Tanzil Quran Text (CC BY 3.0), surahs 1 and 114 only, copyright block kept.
- `fawaz-quran-api/` — fawazahmed0/quran-api (Unlicense), surahs 1 and 114 of three editions.
- `bookscollection/` — Ciyoku/BooksCollection (MIT), two complete short books.
