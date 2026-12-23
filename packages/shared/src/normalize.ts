/**
 * Arabic / Urdu / Persian normalisation for search and matching.
 * The output is never shown to readers: display always uses the original text.
 *
 * Rules (spec §5):
 *  - strip harakat / tashkeel, Quranic annotation marks and tatweel
 *  - unify alef forms (أ إ آ ٱ ٲ ٳ) → ا
 *  - ى / ی / ے / ې → ي  (all yeh variants, incl. Urdu barri ye)
 *  - ة / ۃ / ہ / ە → ه  (teh marbuta and Urdu/Kurdish heh variants)
 *  - ك → ک is reversed here: ک / ڪ → ك  (one kaf for Arabic and Urdu)
 *  - remove zero-width and bidi control characters
 *  - Arabic-Indic and Persian digits → ASCII digits
 *  - collapse whitespace
 */

// Harakat, Quranic marks, superscript alef, small high letters.
const DIACRITICS =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u08D3-\u08FF]/g;
const TATWEEL = /\u0640/g;
// ZWSP/ZWNJ/ZWJ/LRM/RLM, ALM, bidi embeddings & isolates, BOM, soft hyphen
const INVISIBLES = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const CHAR_MAP: Record<string, string> = {
  // alef forms
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ٲ: 'ا',
  ٳ: 'ا',
  // yeh forms
  ى: 'ي',
  ی: 'ي',
  ے: 'ي',
  ې: 'ي',
  ۍ: 'ي',
  // heh / teh marbuta forms
  ة: 'ه',
  ۃ: 'ه',
  ہ: 'ه',
  ە: 'ه',
  // kaf forms
  ک: 'ك',
  ڪ: 'ك',
};

const CHAR_RE = new RegExp(`[${Object.keys(CHAR_MAP).join('')}]`, 'g');

function foldDigits(s: string): string {
  return s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const code = d.charCodeAt(0);
    return String((code >= 0x06f0 ? code - 0x06f0 : code - 0x0660) as number);
  });
}

/** Normalise Arabic-script text (Arabic, Urdu, Persian) for indexing and querying. */
export function normalizeArabic(input: string): string {
  if (!input) return '';
  // NFKC folds presentation forms (e.g. ﻻ → لا, ﷺ → its words) into plain letters.
  let s = input.normalize('NFKC');
  s = s.replace(INVISIBLES, '');
  s = s.replace(DIACRITICS, '');
  s = s.replace(TATWEEL, '');
  s = s.replace(CHAR_RE, (c) => CHAR_MAP[c] ?? c);
  s = foldDigits(s);
  return s.replace(/\s+/g, ' ').trim();
}

/** Normalise any query: Arabic-script rules plus lower-casing for Latin text. */
export function normalizeQuery(input: string): string {
  return normalizeArabic(input).toLocaleLowerCase('en');
}

const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** True when the string contains Arabic-script characters. */
export function hasArabicScript(s: string): boolean {
  return ARABIC_SCRIPT.test(s);
}

/**
 * Closes the space some sources leave before an apostrophe in an English contraction or
 * possessive: "Allah ’s" → "Allah’s", "one 's" → "one's", "don ’t" → "don’t". An opening quote
 * (“says ’God…”) or an ʿayn mark (“ibn ’Isma‘il”) is left alone: the letters after the mark must
 * be a contraction ending, followed by a non-letter.
 */
export function tidyApostrophes(s: string): string {
  return s.replace(/(\p{L}) ([’'])(s|t|ll|re|ve|d|m)(?![\p{L}])/gu, '$1$2$3');
}
