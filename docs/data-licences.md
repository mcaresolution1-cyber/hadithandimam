# Data licence register

The source of truth is `packages/db/src/seed/sources.ts`, loaded into the `sources` table by
`pnpm db:seed`. Every book, translation, ayah, dua and dictionary entry points at a source.

**Rules**

- A blank licence means none is stated: treat it as all rights reserved, keep it `pending`, and
  do not publish without written permission from the owner.
- The database refuses to publish a book unless its source is `cleared` and a licence is recorded
  (`books_publish_gate` trigger), and refuses to withdraw clearance from a source that still has
  published books (`sources_publish_guard`).
- Non-commercial sources (`commercial_ok = false`, e.g. OpenITI) are only publishable while
  `ALLOW_NONCOMMERCIAL_SOURCES=true`, i.e. while the app is free and non-profit
  (`canPublish` in `packages/shared/src/licence.ts`).
- Credits on book pages and the Credits screen come from `attribution_text`.

- **Translations keep their own copyright.** The fawazahmed0 repository is Unlicense, but many of
  its editions (including the default Urdu and English ones) were taken from tanzil.net, whose
  translation pages say the translations belong to their translators. Every translation row stores
  the translator and is shown with that credit. Before any commercial use, confirm terms for each
  translator.
- **Thaqalayn translations** likewise belong to their named translators (CC BY 4.0 on the site).

| Key                    | Source                        | Licence                                              | Permission | Commercial | Use                                                     |
| ---------------------- | ----------------------------- | ---------------------------------------------------- | ---------- | ---------- | ------------------------------------------------------- |
| thaqalayn              | Thaqalayn                     | CC BY 4.0 (site); translations belong to translators | cleared    | yes        | Main hadith source; credit Thaqalayn and the translator |
| thaqalayn-api-net      | ThaqalaynAPI                  | Code GPL-3.0; data from Thaqalayn                    | pending    | no         | Backup and cross-check only                             |
| fawaz-quran-api        | fawazahmed0/quran-api         | Unlicense                                            | cleared    | yes        | Quran translations incl. Urdu                           |
| tanzil                 | Tanzil Quran Text             | CC BY 3.0, verbatim only                             | cleared    | yes        | Canonical Quran Arabic                                  |
| quran-foundation       | Quran.com API v4              | Quran Foundation terms                               | pending    | no         | Audio, tafsir, word-by-word (needs credentials)         |
| fawaz-hadith-api       | fawazahmed0/hadith-api        | Unlicense                                            | cleared    | yes        | Optional comparative section                            |
| islamshia-shia-hadith  | IslamShia-project/shia-hadith | none stated                                          | pending    | no         | Ask permission                                          |
| ciyoku-bookscollection | Ciyoku/BooksCollection        | MIT                                                  | cleared    | yes        | Text books with page citations                          |
| shiavault-library      | shiavault-library             | none stated                                          | pending    | no         | Check per book, ask permission                          |
| openiti                | OpenITI                       | CC BY-NC-SA 4.0                                      | cleared    | no         | Only while free and non-profit                          |
| camel-tools            | CAMeL Tools                   | MIT                                                  | cleared    | yes        | Morphology and lemmas                                   |
| quranic-arabic-corpus  | Quranic Arabic Corpus         | GNU GPL (to confirm)                                 | pending    | no         | Word morphology after confirming terms                  |
| dev-fixture            | Development fixture           | placeholder                                          | cleared    | no         | `pnpm seed:dev` only; never in production               |
