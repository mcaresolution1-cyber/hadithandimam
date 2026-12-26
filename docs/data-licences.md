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
- **Five thaqalayn.net books fetched through ThaqalaynAPI (owner's decision, 2026-12-23).**
  Man La Yahduruhu al-Faqih, Tahdhib al-Ahkam, Kamal al-Din, Al-Imama wa'l-Tabsira and Fadail
  al-Ashhur al-Thalatha are on thaqalayn.net but not on `api.thaqalayn.com`. The owner decided to
  publish them as Thaqalayn content, under the same terms as the other Thaqalayn books: they are
  stored under source `thaqalayn`, every hadith links to its thaqalayn.net page, and every
  translation is credited to its translator (Bab Ul Qaim Publications; Haydar Ali Shaykh ibn
  Muhammad; Sayyid Athar Husain S. H. Rizvi; Haseeb Hassan). ThaqalaynAPI itself stays `pending`:
  it is only the route the files were fetched by, and nothing else is published from it. If
  Thaqalayn or a translator objects, unpublish those books in the admin.
- **Dictionary data (milestone 11), for the owner to confirm.** The CAMeL Tools code is MIT, but
  the `calima-msa-r13` morphology data it uses is GPL v2 (derived from Aramorph). The app stores
  lemmas, roots and short English glosses taken from it and shows them per word with attribution.
  Showing them is not distribution of the database, but offering the `dictionary_entries` /
  `word_forms` tables for bulk download (an offline pack, a public dump) would be, and would have
  to be under GPL v2. Lane's Lexicon text is public domain (1863–93); the Perseus digital edition
  is CC BY-SA, so the credit line is shown with every entry and derived bulk copies must be
  CC BY-SA. If either condition is unacceptable, set the source to `pending` in the admin: its
  entries disappear from every route at once.

| Key                    | Source                                 | Licence                                              | Permission | Commercial | Use                                                                  |
| ---------------------- | -------------------------------------- | ---------------------------------------------------- | ---------- | ---------- | -------------------------------------------------------------------- |
| thaqalayn              | Thaqalayn                              | CC BY 4.0 (site); translations belong to translators | cleared    | yes        | Main hadith source; credit Thaqalayn and the translator              |
| thaqalayn-api-net      | ThaqalaynAPI                           | Code GPL-3.0; data from Thaqalayn                    | pending    | no         | Cross-check; fetch route for 5 thaqalayn.net books (see below)       |
| fawaz-quran-api        | fawazahmed0/quran-api                  | Unlicense                                            | cleared    | yes        | Quran translations incl. Urdu                                        |
| tanzil                 | Tanzil Quran Text                      | CC BY 3.0, verbatim only                             | cleared    | yes        | Canonical Quran Arabic                                               |
| quran-foundation       | Quran.com API v4                       | Quran Foundation terms                               | pending    | no         | Audio, tafsir, word-by-word (needs credentials)                      |
| fawaz-hadith-api       | fawazahmed0/hadith-api                 | Unlicense                                            | cleared    | yes        | Optional comparative section                                         |
| islamshia-shia-hadith  | IslamShia-project/shia-hadith          | none stated                                          | pending    | no         | Ask permission                                                       |
| ciyoku-bookscollection | Ciyoku/BooksCollection                 | MIT                                                  | cleared    | yes        | Text books with page citations                                       |
| shiavault-library      | shiavault-library                      | none stated                                          | pending    | no         | Check per book, ask permission                                       |
| openiti                | OpenITI                                | CC BY-NC-SA 4.0                                      | cleared    | no         | Only while free and non-profit                                       |
| camel-tools            | CAMeL Tools                            | MIT                                                  | cleared    | yes        | Morphology and lemmas (code)                                         |
| camel-calima-msa       | CAMeL morphology data (calima-msa-r13) | GNU GPL v2                                           | cleared    | yes        | Lemmas, roots, English glosses; bulk redistribution must stay GPL v2 |
| lane-lexicon           | Lane's Lexicon (Perseus XML)           | Public-domain text; Perseus edition CC BY-SA         | cleared    | yes        | Root articles; credit Perseus; ShareAlike                            |
| quranic-arabic-corpus  | Quranic Arabic Corpus                  | GNU GPL (to confirm)                                 | pending    | no         | Word morphology after confirming terms                               |
| dev-fixture            | Development fixture                    | placeholder                                          | cleared    | no         | `pnpm seed:dev` only; never in production                            |

## Audio and Quran sources added in the free-stack upgrade

| Source                                                  | Used for                                                             | Licence / terms                                                        | Status                                                      |
| ------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| EveryAyah.com                                           | Qari recitations, ayah by ayah (streamed in the browser, not stored) | No licence file published; credited on every recitation                | Streamed only, credited "Recitation: EveryAyah.com"         |
| Islamic Network CDN (alquran.cloud)                     | Fallback recitation files                                            | No licence file published; credited                                    | Streamed only                                               |
| Sleep sounds (rain, storm, wind, waves)                 | Ambience under the recitation in Sleep mode                          | Synthesised on the device by `apps/web/lib/ambience.ts`; no recordings | Our own code; nothing downloaded or licensed                |
| Microsoft Edge neural voices                            | Synthetic narration of published text                                | Unofficial service, no published server terms                          | Labelled "Synthetic speech"; falls back to the device voice |
| fawazahmed0/quran-api (`urd-muhammadhussain`, Najafi)   | Urdu Quran translation                                               | Unlicense (public domain)                                              | Imported and published                                      |
| Ciyoku/BooksCollection                                  | Book importer                                                        | MIT                                                                    | Importer available                                          |
| duas-pro/shia-duas-api                                  | Duas                                                                 | **No licence found**                                                   | Not imported: a blank licence means all rights reserved     |
| mustafa0x/quran-morphology (Quranic Arabic Corpus fork) | Word-by-word (root, lemma)                                           | **No licence file in the fork**                                        | Not imported until the licence is confirmed                 |
| Quran.com API word-by-word                              | Word glosses                                                         | Terms not cleared; host not reachable from the build environment       | Not imported                                                |

## Book covers

Books show a generated cover (title on a coloured frame) unless an admin uploads one in
**Admin → Books**. An upload needs a note saying where the image came from and who allowed its use;
the note is stored on the book (`books.cover_permission`) and in the audit log. Printed covers
belong to their publishers and app artwork to its makers: upload only covers you own or have
permission to use. No covers are imported automatically.

## Prayer record, qadha, Salat al-Ayat and mushaf pages

- **Rulings** shown on the prayer, qadha and Salat al-Ayat screens are short summaries, each
  linked to the ruling it comes from in Ayatullah Sistani's _Islamic Laws_ (English edition) on
  sistani.org: prayer times 717, 723, 726, 728; travel (qasr) 1258; Salat al-Ayat 1470, 1474,
  1478, 1486, 1487. The ruling text is not copied into the app. No "fadilah" (preferred) times
  are shown, because they are not stated in those chapters.
- **Eclipses** are computed on the device with `astronomy-engine` (MIT licence). Penumbral lunar
  eclipses are not listed.
- **Mushaf page boundaries** (604 Madani pages) come from the Tanzil Quran metadata v1.0,
  © 2008-2009 Tanzil.info, Creative Commons Attribution 3.0, kept with its notice in
  `apps/web/lib/mushaf-pages.ts`.
- **Dua kinds** (Ta'qibat, Munajat, Supplications, Ziyarat) are read from each dua's imported
  category and English title; nothing is added to the data.
- The prayer record, travel setting and qadha counts are kept on the reader's device only
  (`localStorage`), like the reading streak.

## Pilgrimage: ziyarat places, Hajj and Umrah

- **Coordinates and Arabic names** of the shrines, the Hajj sites and the meqats come from
  Wikidata (CC0, public domain). Each place keeps its Wikidata item id in
  `apps/web/lib/holy-places.ts` so it can be checked. Urdu names are our own.
- **Maps** are drawn on the device from those coordinates as SVG. No map tiles or map service
  are used, so nothing is fetched and they work offline. "Open in maps" links to
  openstreetmap.org at the place's coordinates.
- **Steps of Umrah and Hajj** follow Ayatullah Sistani's _Hajj Rituals_ (English edition) on
  sistani.org: Umrat al-Tamattu' (rule 148), Hajj al-Tamattu' (rule 149) and Umrat al-Mufradah
  (rule 139). Saʿy is seven laps from Safa ending at Marwah (rule 335), and tawaf is seven
  rounds from the Black Stone. The meqats come from the chapter "Meqats for wearing ihram".
  Each step is a short summary in our own words, linked to its chapter. The ruling text is not
  copied into the app.
- **Ziyarat texts** linked from each shrine are the imported Zad al-Ma'ad ziyarat already in
  the library; nothing is added to the data.
- Hajj step ticks are kept on the reader's device only (`localStorage`, key `hl:hajj`).
