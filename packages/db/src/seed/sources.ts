/**
 * Licence register (spec §6, sources checked 1 Dec 2026).
 * A blank licence means none is stated: treat as all rights reserved, permission "pending".
 * Edit here, then run `pnpm db:seed`; the seed upserts by `key`.
 */
export interface SourceSeed {
  key: string;
  name: string;
  url: string;
  license: string | null;
  attributionText: string | null;
  termsUrl: string | null;
  commercialOk: boolean;
  permissionStatus: 'cleared' | 'pending' | 'denied';
  notes: string;
}

export const SOURCE_REGISTER: SourceSeed[] = [
  {
    key: 'thaqalayn',
    name: 'Thaqalayn',
    url: 'https://thaqalayn.net',
    license: 'CC BY 4.0 (site); translations belong to their translators',
    attributionText:
      'Arabic hadith text and English translations from Thaqalayn (thaqalayn.net), CC BY 4.0. Each translation is credited to its translator.',
    termsUrl: 'https://thaqalayn.net',
    commercialOk: true,
    permissionStatus: 'cleared',
    notes:
      'Main hadith source (api.thaqalayn.com). Import once per volume, re-sync monthly by updated_at. Always show the translator credit.',
  },
  {
    key: 'thaqalayn-api-net',
    name: 'ThaqalaynAPI (MohammedArab1)',
    url: 'https://www.thaqalayn-api.net',
    license: 'Code GPL-3.0; data from Thaqalayn',
    attributionText: null,
    termsUrl: 'https://github.com/MohammedArab1/ThaqalaynAPI',
    commercialOk: false,
    permissionStatus: 'pending',
    notes: 'Backup and cross-check only. Never published from directly.',
  },
  {
    key: 'fawaz-quran-api',
    name: 'fawazahmed0/quran-api',
    url: 'https://github.com/fawazahmed0/quran-api',
    license: 'Unlicense',
    attributionText:
      'Quran translations from fawazahmed0/quran-api; each edition credited to its translator.',
    termsUrl: 'https://github.com/fawazahmed0/quran-api/blob/1/LICENSE',
    commercialOk: true,
    permissionStatus: 'cleared',
    notes: 'Import Quran translations once, including Urdu (Zeeshan Haider Jawadi, Ahmed Ali).',
  },
  {
    key: 'tanzil',
    name: 'Tanzil Quran Text',
    url: 'https://tanzil.net',
    license: 'CC BY 3.0 (verbatim copies only)',
    attributionText:
      'Quran text from the Tanzil Quran Text (tanzil.net), CC BY 3.0. Copied without changes.',
    termsUrl: 'https://tanzil.net/docs/text_license',
    commercialOk: true,
    permissionStatus: 'cleared',
    notes: 'Canonical Quran Arabic text. Do not modify; link to tanzil.net.',
  },
  {
    key: 'quran-foundation',
    name: 'Quran.com API v4 / Quran Foundation',
    url: 'https://api-docs.quran.foundation',
    license: 'Quran Foundation API terms',
    attributionText: null,
    termsUrl: 'https://api-docs.quran.foundation',
    commercialOk: false,
    permissionStatus: 'pending',
    notes:
      'Reciter audio links, tafsir, word-by-word. Needs OAuth2 client credentials and terms acceptance.',
  },
  {
    key: 'fawaz-hadith-api',
    name: 'fawazahmed0/hadith-api',
    url: 'https://github.com/fawazahmed0/hadith-api',
    license: 'Unlicense',
    attributionText: 'Sunni hadith collections from fawazahmed0/hadith-api.',
    termsUrl: 'https://github.com/fawazahmed0/hadith-api/blob/1/LICENSE',
    commercialOk: true,
    permissionStatus: 'cleared',
    notes: 'Optional comparative section only.',
  },
  {
    key: 'islamshia-shia-hadith',
    name: 'IslamShia-project/shia-hadith',
    url: 'https://github.com/IslamShia-project/shia-hadith',
    license: null,
    attributionText: null,
    termsUrl: null,
    commercialOk: false,
    permissionStatus: 'pending',
    notes: 'No licence stated. Ask permission. Persian useful as a translation pivot.',
  },
  {
    key: 'ciyoku-bookscollection',
    name: 'Ciyoku/BooksCollection',
    url: 'https://github.com/Ciyoku/BooksCollection',
    license: 'MIT',
    attributionText: 'Arabic book texts from Ciyoku/BooksCollection (MIT).',
    termsUrl: 'https://github.com/Ciyoku/BooksCollection',
    commercialOk: true,
    permissionStatus: 'cleared',
    notes: '54 Shia Arabic books as TXT with chapter and page markers. Import as text books.',
  },
  {
    key: 'shiavault-library',
    name: 'shiavault/shiavault-library',
    url: 'https://github.com/shiavault/shiavault-library',
    license: null,
    attributionText: null,
    termsUrl: null,
    commercialOk: false,
    permissionStatus: 'pending',
    notes: 'No licence stated. Check per book and ask permission.',
  },
  {
    key: 'openiti',
    name: 'OpenITI (Zenodo 2025.1.9)',
    url: 'https://zenodo.org/communities/openiti',
    license: 'CC BY-NC-SA 4.0',
    attributionText: 'Texts from the Open Islamicate Texts Initiative (OpenITI), CC BY-NC-SA 4.0.',
    termsUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    commercialOk: false,
    permissionStatus: 'cleared',
    notes:
      'Non-commercial: only while the app is free and non-profit (ALLOW_NONCOMMERCIAL_SOURCES).',
  },
  {
    key: 'camel-tools',
    name: 'CAMeL Tools',
    url: 'https://github.com/CAMeL-Lab/camel_tools',
    license: 'MIT',
    attributionText: 'Arabic morphology and lemmas by CAMeL Tools (MIT).',
    termsUrl: 'https://github.com/CAMeL-Lab/camel_tools/blob/master/LICENSE',
    commercialOk: true,
    permissionStatus: 'cleared',
    notes: 'Dictionary roots and lemmas.',
  },
  {
    key: 'quranic-arabic-corpus',
    name: 'Quranic Arabic Corpus',
    url: 'https://corpus.quran.com',
    license: 'GNU GPL (to be confirmed)',
    attributionText: null,
    termsUrl: 'https://corpus.quran.com/license.jsp',
    commercialOk: false,
    permissionStatus: 'pending',
    notes: 'Quran word morphology. Confirm licence terms before publishing.',
  },
];

/** Marks development fixtures. Never deployed to production. */
export const FIXTURE_SOURCE: SourceSeed = {
  key: 'dev-fixture',
  name: 'Development fixture (not real content)',
  url: 'https://example.invalid/fixture',
  license: 'Fixture: placeholder text for local development only',
  attributionText: 'Placeholder text for development. Not a real hadith or book.',
  termsUrl: null,
  commercialOk: false,
  permissionStatus: 'cleared',
  notes: 'Created by `pnpm seed:dev`. Must not exist in production.',
};
