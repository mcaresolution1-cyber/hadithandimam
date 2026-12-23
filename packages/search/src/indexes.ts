import type { Settings } from 'meilisearch';

/** Search scopes, one Meilisearch index each. */
export const SCOPES = [
  'hadith',
  'books',
  'quran',
  'pages',
  'duas',
  'narrators',
  'dictionary',
] as const;
export type Scope = (typeof SCOPES)[number];

/** Index names carry a prefix so several environments can share one Meilisearch. */
export const indexName = (scope: Scope, prefix = process.env.MEILI_INDEX_PREFIX ?? 'hl') =>
  `${prefix}_${scope}`;

const ARABIC = ['ar', 'ar_norm', 'title_ar', 'chapter_ar'];

/**
 * Meilisearch splits the Arabic article (ال, ٱل in Uthmani script) into its own token; as a word it
 * would match nearly every document, so it is a stop word.
 */
const STOP_WORDS = ['ال', 'ٱل', 'the', 'of', 'and'];

/** Ranking: original text first (so highlights land on it), then the normalised copy, then translations. */
const SPECIFIC: Record<Scope, Settings> = {
  hadith: {
    searchableAttributes: [
      'ar',
      'ar_norm',
      'en',
      'ur',
      'chapter_ar',
      'chapter_en',
      'book_title_en',
      'book_title_ar',
      'number_text',
    ],
    filterableAttributes: ['book', 'category', 'author', 'grade', 'langs', 'volume'],
    sortableAttributes: ['order'],
    displayedAttributes: ['*'],
    localizedAttributes: [{ attributePatterns: ARABIC, locales: ['ara'] }],
  },
  books: {
    searchableAttributes: [
      'title_en',
      'title_ar',
      'title_ur',
      'title_norm',
      'book_title_en',
      'book_title_ar',
      'author',
    ],
    filterableAttributes: ['book', 'kind', 'category', 'author_id'],
    displayedAttributes: ['*'],
    localizedAttributes: [
      { attributePatterns: ['title_ar', 'title_norm', 'book_title_ar'], locales: ['ara'] },
    ],
  },
  quran: {
    searchableAttributes: ['ar', 'ar_norm', 'en', 'ur', 'surah_name', 'verse_key'],
    filterableAttributes: ['surah', 'langs'],
    sortableAttributes: ['order'],
    displayedAttributes: ['*'],
    localizedAttributes: [{ attributePatterns: ['ar', 'ar_norm'], locales: ['ara'] }],
  },
  pages: {
    searchableAttributes: ['ar', 'ar_norm', 'chapter_ar'],
    filterableAttributes: ['book', 'category', 'author', 'volume', 'pdf', 'ocr'],
    sortableAttributes: ['order'],
    displayedAttributes: ['*'],
    localizedAttributes: [{ attributePatterns: ['ar', 'ar_norm', 'chapter_ar'], locales: ['ara'] }],
  },
  duas: {
    searchableAttributes: ['title_en', 'title_ar', 'title_ur', 'ar', 'ar_norm', 'en', 'ur'],
    filterableAttributes: ['category', 'langs'],
    displayedAttributes: ['*'],
    localizedAttributes: [{ attributePatterns: ['title_ar', 'ar', 'ar_norm'], locales: ['ara'] }],
  },
  narrators: {
    searchableAttributes: ['name_ar', 'name_norm', 'name_en', 'kunya', 'laqab'],
    filterableAttributes: ['tabaqa'],
    displayedAttributes: ['*'],
    localizedAttributes: [
      { attributePatterns: ['name_ar', 'name_norm', 'kunya', 'laqab'], locales: ['ara'] },
    ],
  },
  dictionary: {
    // Transliteration first: "ilm" or "salah" should find علم and صلاة before English glosses.
    searchableAttributes: ['translit', 'ar', 'ar_norm', 'root', 'en', 'ur'],
    filterableAttributes: ['pos', 'root'],
    sortableAttributes: ['freq'],
    displayedAttributes: ['*'],
    // Common words first among equally good matches.
    rankingRules: ['words', 'typo', 'proximity', 'attribute', 'exactness', 'freq:desc'],
    localizedAttributes: [{ attributePatterns: ['ar', 'ar_norm', 'root'], locales: ['ara'] }],
  },
};

/**
 * Typo tolerance is off for Arabic-script fields: roots are three or four letters, so one edit
 * turns a word into a different one (نماز would match نازلة). English keeps it.
 */
const ARABIC_SCRIPT_FIELDS = [
  'ar',
  'ar_norm',
  'ur',
  'title_ar',
  'title_ur',
  'title_norm',
  'chapter_ar',
  'book_title_ar',
  'name_ar',
  'name_norm',
  'kunya',
  'laqab',
  'surah_name',
  'root',
];

export const SETTINGS = Object.fromEntries(
  Object.entries(SPECIFIC).map(([k, v]) => [
    k,
    {
      ...v,
      stopWords: STOP_WORDS,
      typoTolerance: {
        disableOnAttributes: ARABIC_SCRIPT_FIELDS.filter((f) =>
          v.searchableAttributes?.includes(f),
        ),
        // Dictionary words are short: one typo turned "salah" into "salad" and "salary".
        ...(k === 'dictionary' ? { minWordSizeForTypos: { oneTypo: 6, twoTypos: 10 } } : {}),
      },
    },
  ]),
) as Record<Scope, Settings>;
