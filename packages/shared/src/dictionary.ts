import { normalizeArabic } from './normalize.js';

/**
 * Arabic word helpers shared by the dictionary importer, the API and the tap-a-word popover, so
 * that "a word" means the same thing everywhere.
 */

// Letters (hamza..yeh, alef wasla..Persian/Urdu letters) with harakat, superscript alef,
// Quranic marks and tatweel inside the word.
const WORD_RE =
  // The class lists combining marks (harakat) on purpose: they belong to the word.
  // eslint-disable-next-line no-misleading-character-class
  /[\u0621-\u063A\u0641-\u064A\u0671-\u06D3\u06D5\u06FA-\u06FF][\u0621-\u065F\u0670-\u06D3\u06D5-\u06ED\u06FA-\u06FF\u08D3-\u08FF\u0640]*/g;

export interface ArabicToken {
  word: string;
  start: number;
  end: number;
}

/** The Arabic words of a text, in order, with their offsets. Their index is the token position. */
export function arabicWords(text: string): ArabicToken[] {
  const out: ArabicToken[] = [];
  for (const m of text.matchAll(WORD_RE))
    out.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

/** The Arabic word at a character offset (or touching it), if any. */
export function arabicWordAt(text: string, offset: number): ArabicToken | null {
  for (const t of arabicWords(text)) {
    if (offset >= t.start && offset <= t.end) return t;
    if (t.start > offset) break;
  }
  return null;
}

/** A word as typed or tapped, reduced to a lookup form: one Arabic word, tatweel removed. */
export function cleanArabicWord(input: string): string {
  const t = arabicWords(input.normalize('NFC'))[0];
  return t ? t.word.replace(/\u0640/g, '') : '';
}

/** Root letters with hamza forms unified (أ إ آ ؤ ئ → ء) and separators removed. */
export function rootLetters(root: string): string {
  // Fold hamza carriers first: the general normaliser would turn أ into a plain alef.
  return normalizeArabic(root.normalize('NFC').replace(/[أإآؤئ]/g, 'ء')).replace(
    /[^\u0621-\u064A]/g,
    '',
  );
}

/**
 * Key for matching roots across sources: weak letters and hamza (ا و ي ى ء) become "#", as in
 * CAMeL's root notation (ق.#.ل), so قول and قيل share a key with CAMeL's ق#ل.
 */
export function rootKey(root: string): string {
  return rootLetters(root.replace(/#/g, 'ء')).replace(/[اويىء]/g, '#');
}
