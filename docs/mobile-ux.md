# Mobile-first UX: what the app does against the blueprint

The "Islamic App Mobile-First UX & Feature Blueprint" in three phases, item by item, with where it
lives and what is still open. Everything below runs in the web app (installable PWA); the Android
app wraps the same build (see `apps/mobile/README.md`).

## Navigation: five fixed tabs

| Tab     | Screens                                                                                                                                 | Switch between them                       |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Today   | `/`, `/prayer`, `/qibla`, `/calendar`, `/tasbih`, `/welcome`                                                                            | Tiles on Today; section tabs on the tools |
| Library | `/library`, books, chapters, hadith, narrators, PDFs, requests                                                                          | Reader, contents drawer                   |
| Worship | `/quran`, `/duas` (Duas & Ziyarat), `/amaal`                                                                                            | Section tabs                              |
| Search  | `/search`, `/ask`, `/dictionary`                                                                                                        | Section tabs                              |
| Me      | `/me` (streak, language and theme, bookmarks with folders, notes, history, downloads), `/settings`, `/explore` (all sections), `/admin` | List rows                                 |

The tab bar is the same on every screen and in every phase (`components/Nav.tsx`, `TABS`); a
screen that is not a tab of its own keeps its parent tab selected. Labels are one or two words in
English, Urdu and Arabic. Moving between screens never reloads the document
(`e2e/navigation.spec.ts`, `qa-checklist.cjs` › `nav.noReload`).

## The twelve UX rules

1. **Tab bar** with safe-area padding: `.hl-bottomnav`, `env(safe-area-inset-bottom)`.
2. **No reloads**: client navigation throughout; checked by e2e and the QA script.
3. **Thumb zone**: on phones the reader's top bar holds back, title and progress only; previous,
   contents, reading settings and next sit in a toolbar above the tab bar (`.reader-toolbar`),
   and above the mini-player when audio plays.
4. **Reader settings sheet**: separate sizes for Arabic, Urdu and translation, line spacing,
   themes, Urdu font, languages (keeping only Arabic hides translations), isnad (tap to show,
   always shown, hidden) and transliteration on or off. Saved in a cookie, so the server renders
   them without a flash.
5. **Reading flow**: progress bar, position saved per chapter, and an end-of-chapter card naming
   the next chapter (prefetched, so it opens at once). Swipe and arrow keys move between
   chapters. _Open:_ the next chapter is opened by the card or a swipe; it does not yet append
   itself to the same scroll.
6. **Immersive mode**: a tap on the page (not on Arabic, which opens the dictionary, or on a
   control) hides the bars; another tap brings them back. Swipes are mirrored in RTL.
7. **Offline**: service worker, downloads in Me, offline page and indicator.
8. **Installable**: manifest with maskable icons and home-screen shortcuts (Prayer times, Tasbih,
   Search, Library).
9. **Calm cards**: one card style for Today, worship tools and the reader.
10. **Fonts**: Amiri (Arabic), Uthmani or Indo-Pak script for the Quran, Noto Nastaliq Urdu
    (Naskh optional), Inter.
11. **Skeletons, not spinners** on every client-loaded screen.
12. **Language switch in reach** in the top bar on every phone screen, and in Me.

## Phase 1

All in place: tabs, reader with isnad, gradings and copy (the copy button copies the matn without
the isnad, with the citation), Quran reader, Duas & Ziyarat with transliteration, search,
bookmarks, Continue Reading on Today, English, Urdu and Arabic interface, PWA, admin.

## Phase 2

- **Prayer times** (`lib/prayer.ts`, `/prayer`): calculated on the device with
  [adhan](https://github.com/batoulapps/adhan-js) (MIT). Ja'fari methods: Leva Institute, Qum
  (Fajr 16°, Maghrib 4°, Isha 14°, the default) and University of Tehran (17.7°, 4.5°, 14°).
  Maghrib is after the eastern redness has gone, not at sunset; midnight is half way from sunset
  to Fajr. The place comes from the browser's location or a list of cities and stays on the
  device. _Check against a known source:_ `lib/prayer.test.ts` compares Qum on both solstices with
  a separate implementation of the PrayTimes.org algorithm using the same angles; all times agree
  to the minute.
- **Adhan alerts** for Fajr, Dhuhr and Maghrib, and **occasion reminders** the day before:
  notifications while the app is open or installed and running. _Open:_ alerts with the app
  closed need Web Push (VAPID keys on the server).
- **Qibla** (`/qibla`): bearing from true north, a live compass where the phone has one (iOS asks
  for permission), and the direction and distance to the Kaaba, the Prophet's Mosque, Najaf,
  Karbala, Kazimayn, Samarra, Mashhad and Qum.
- **Hijri calendar** (`packages/shared/src/hijri.ts`, `/calendar`): Umm al-Qura, with a −2…+2 day
  setting for local moon sighting. Occasions (`occasions.ts`) are the dates commonly observed in
  the Shia calendar; where other dates are also reported the calendar says so.
- **Amaal** (`/amaal`, Today card): each Hijri month links to its chapter of Zad al-Maad (Allama
  Majlisi), matched by the month names in the chapter titles, plus "every month" and the
  taqibaat after the daily prayers, all from the imported books.
- **Tasbih** (`/tasbih`): the Tasbih of Sayyida Zahra follows the hadith it cites (Al-Kafi,
  found in the library by search and checked against its text): 34 takbir, 33 tahmid, 33 tasbih,
  with a vibration on each count and a longer one between phrases. Free count to 33, 100 or 1000.
- **Audio** with mini-player and sleep timer, **dictionary**, **Ask**, **notes**, **downloads**,
  **share cards**, **review queue**, Quran **go to ayah** and **Indo-Pak script**: in place.
- _Open:_ Urdu translations of hadith. The library has Urdu for the Quran; hadith in Urdu
  arrive through the translation and review queue in the admin.

## Phase 3

- **PDF library** with translation, **book requests**, **folders** for bookmarks, and **AI search
  in PDFs** (Ask retrieves from PDF pages as well as hadith, and cites the page): in place.
- **Daily goal and streak** (`lib/streak.ts`): each chapter, hadith or page opened counts once a
  day; the goal (1, 3, 5 or 10) is set in Me. Kept on the device.
- **Android app**: the PWA meets the Trusted Web Activity requirements (standalone display,
  192 and 512 icons, maskable icon, start URL, shortcuts). `/.well-known/assetlinks.json` is
  served once `ANDROID_PACKAGE` and `ANDROID_CERT_SHA256` are set; until then it answers 404.
  _Open:_ building the package (Bubblewrap or PWABuilder), signing it, and the Play Console
  listing need a Play developer account.
- _Open:_ **home-screen widgets** need the native app (a web app cannot place widgets); the
  manifest shortcuts are the nearest thing until then.
