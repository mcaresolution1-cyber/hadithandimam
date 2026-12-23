/*
 * Arabic → Latin transliteration for dictionary search, so a reader can type "ilm", "salah",
 * "tawhid" or "kitaab". Deterministic and driven by the vowel marks (the dictionary's lemmas are
 * fully vocalised); without marks it falls back to the consonants with long vowels. Both the
 * stored forms and the queries go through `normalizeTranslit`, which forgives the usual spelling
 * variants: ʿilm / 'ilm / ilm / ilmun, salaah / salah / salat, tawheed / tauhid / tawhid,
 * kitaab / kitab.
 */

const CONSONANT: Record<string, string> = {
  ب: 'b',
  ت: 't',
  ث: 'th',
  ج: 'j',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'dh',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'd',
  ط: 't',
  ظ: 'z',
  ع: '',
  غ: 'gh',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  ء: '',
  أ: '',
  إ: '',
  ؤ: '',
  ئ: '',
  پ: 'p',
  چ: 'ch',
  ژ: 'zh',
  گ: 'g',
  ک: 'k',
  ی: 'y',
  ہ: 'h',
};
const FATHA = '\u064E';
const DAMMA = '\u064F';
const KASRA = '\u0650';
const SHADDA = '\u0651';
const SUKUN = '\u0652';
const TANWIN = /[\u064B-\u064D]/;
const DAGGER_ALIF = '\u0670';

/** Query and index form: lower case, no diacritics or ʿʾ, doubled vowels collapsed. */
export function normalizeTranslit(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[ʿʾʻʼ'`’‘-]/g, '')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'u')
    .replace(/([aiu])\1+/g, '$1')
    .replace(/au/g, 'aw')
    .replace(/ai/g, 'ay')
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** One word, vocalised or not, in plain Latin letters (before normalisation). */
function word(ar: string): string {
  const chars = [...ar.replace(/\u0640/g, '')];
  let out = '';
  // The article: al- (sun letters keep "al" too, as readers search for "al-kafi", not "ak-kafi").
  let i = 0;
  if (chars[0] === 'ا' && chars[1] === 'ل' && chars.length > 3) {
    out = 'al';
    i = 2;
    if (chars[i] === SUKUN) i++;
  }
  for (; i < chars.length; i++) {
    const c = chars[i]!;
    const next = chars[i + 1];
    const last = i === chars.length - 1 || /^[\u064B-\u065F]+$/.test(chars.slice(i + 1).join(''));
    if (c === SHADDA) {
      // Doubles the last consonant (the vowel mark may come before or after the shadda).
      out = out.replace(/(th|kh|dh|sh|gh|[b-df-hj-np-tv-z])([aiu]?)$/, '$1$1$2');
      continue;
    }
    if (c === FATHA) {
      out += 'a';
      continue;
    }
    if (c === KASRA) {
      out += 'i';
      continue;
    }
    if (c === DAMMA) {
      out += 'u';
      continue;
    }
    if (c === SUKUN || TANWIN.test(c)) continue;
    if (c === DAGGER_ALIF || c === 'ٰ') {
      out += 'a';
      continue;
    }
    if (c === 'ا' || c === 'آ' || c === 'ى') {
      out += c === 'آ' ? 'a' : /[a]$/.test(out) ? 'a' : i === 0 ? 'a' : 'a';
      continue;
    }
    if (c === 'ة') {
      out += 'h';
      continue;
    }
    if (c === 'و') {
      // A long u after damma (or with no vowel marked between consonants), else the consonant w.
      if (/u$/.test(out) || (!/[aiu]$/.test(out) && out && next && !/[\u064E-\u0650]/.test(next)))
        out += 'u';
      else out += 'w';
      continue;
    }
    if (c === 'ي' || c === 'ی') {
      if (/i$/.test(out) || (last && out)) out += 'i';
      else out += 'y';
      continue;
    }
    out += CONSONANT[c] ?? '';
  }
  return out;
}

/**
 * Latin forms of an Arabic word or phrase, normalised: the main one first, then a variant ending
 * in t for a final tā' marbūṭa (ṣalāh / ṣalāt).
 */
export function transliterate(ar: string): string[] {
  const clean = ar.replace(/[^\u0600-\u06FF\s]/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const main = normalizeTranslit(words.map(word).join(' '));
  const forms = new Set([main]);
  if (/ة[\u064B-\u065F]*$/.test(clean)) forms.add(main.replace(/h$/, 't'));
  // Without the article too: "kafi" finds al-Kāfī.
  if (main.startsWith('al') && words[0]!.startsWith('ال')) forms.add(main.replace(/^al/, ''));
  return [...forms].filter(Boolean);
}

/** Whether a query is Latin script (a transliteration or an English word). */
export const isLatinQuery = (q: string) => /^[\p{Script=Latin}\s'’ʿʾ`-]+$/u.test(q.trim());

/**
 * Forms to look up for a Latin query: as typed (normalised), then without a case ending the
 * reader may have added (ilmun, kitabun). Both are tried, as "iman" and "quran" end that way too.
 */
export function translitQueryForms(q: string): string[] {
  const n = normalizeTranslit(q);
  const bare = n.length > 4 ? n.replace(/(un|in|an)$/, '') : n;
  return [...new Set([n, bare])].filter(Boolean);
}

