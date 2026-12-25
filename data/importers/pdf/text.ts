import { normalizeArabic, normalizeQuery } from '@hl/shared';

/** Directional marks and isolates that PDF text layers and Tesseract scatter through RTL text. */
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
/**
 * Arabic presentation forms (letter shapes, lam-alef ligatures) fold to plain letters. The
 * honorific ligatures (U+FDF0–U+FDFF, e.g. ﷺ) are kept as printed: expanding them would put words
 * in the page that the book does not print.
 */
const PRESENTATION = /[\uFB50-\uFDEF\uFE70-\uFEFF]+/g;

/** Cleans page text from a text layer or OCR. Keeps line breaks; trims trailing spaces. */
export function cleanPageText(t: string): string {
  return t
    .replace(BIDI, '')
    .replace(PRESENTATION, (m) => m.normalize('NFKC'))
    .replace(/\f/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Letters on the page, a cheap "is there real text here" measure. */
export const letterCount = (t: string) => (t.match(/\p{L}/gu) ?? []).length;

/** Comparable word tokens: normalised (no diacritics, folded letters), two letters or more. */
export function tokens(t: string): string[] {
  return (normalizeQuery(cleanPageText(t)).match(/\p{L}{2,}/gu) ?? []).filter(Boolean);
}

/**
 * Share of the text layer's words that OCR of the same page also found. A garbled text layer
 * (glyph order broken, diacritics split from their letters, common in Arabic PDFs) scores low even
 * though it "has text". Measured on the fixtures: correct text 0.89, garbled layer 0.59.
 */
export function agreement(layerText: string, ocrText: string): number {
  const layer = tokens(layerText);
  if (!layer.length) return 0;
  const ocr = new Set(tokens(ocrText));
  return layer.filter((w) => ocr.has(w)).length / layer.length;
}
export const TEXT_LAYER_MIN_AGREEMENT = 0.75;

export interface OcrLine {
  text: string;
  confidence: number;
}
export interface OcrPage {
  text: string;
  lines: OcrLine[];
  /** Mean word confidence, 0..1. */
  confidence: number;
  words: number;
}

/**
 * Parses `tesseract … tsv`: words grouped into lines, paragraphs separated by blank lines.
 * Vowel marks between lines of fully vowelled Arabic come back as extra "lines" of noise only a
 * few pixels tall; lines under 40% of a typical text line's height are dropped.
 */
export function parseTesseractTsv(tsv: string): OcrPage {
  type Line = OcrLine & { key: string; para: string; words: number[]; hs: number[] };
  const all: Line[] = [];
  for (const row of tsv.split('\n').slice(1)) {
    const c = row.split('\t');
    if (c.length < 12 || c[0] !== '5') continue;
    const conf = Number(c[10]);
    const word = (c[11] ?? '').replace(BIDI, '').trim();
    if (!word || conf < 0) continue;
    const para = `${c[2]}.${c[3]}`;
    const key = `${para}.${c[4]}`;
    let line = all.at(-1);
    if (!line || line.key !== key) {
      line = { key, para, text: '', confidence: 0, words: [], hs: [] };
      all.push(line);
    }
    line.text += (line.text ? ' ' : '') + word;
    line.words.push(conf / 100);
    line.hs.push(Number(c[9]) || 0);
  }
  // A line's height is its median word height: one stray tall glyph does not make noise a line.
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const height = new Map(all.map((l) => [l, mid(l.hs)]));
  const heights = [...height.values()].sort((a, b) => a - b);
  // Noise can be half the lines, so measure against the 75th percentile, not the median.
  const ref = heights[Math.floor(heights.length * 0.75)] ?? 0;
  const lines = all.filter((l) => !ref || height.get(l)! >= ref * 0.4);
  let text = '';
  let sum = 0;
  let n = 0;
  lines.forEach((l, i) => {
    l.confidence = round(l.words.reduce((a, b) => a + b, 0) / l.words.length);
    sum += l.words.reduce((a, b) => a + b, 0);
    n += l.words.length;
    if (i) text += lines[i - 1]!.para === l.para ? '\n' : '\n\n';
    text += l.text;
  });
  return {
    text: cleanPageText(text),
    lines: lines.map((l) => ({ text: l.text, confidence: l.confidence })),
    confidence: n ? round(sum / n) : 0,
    words: n,
  };
}
const round = (x: number) => Math.round(x * 1000) / 1000;

/** Tesseract language packs for a book language; Arabic is added to Urdu and Persian books for quotations. */
export function tesseractLangs(language: string | null | undefined, installed: string[]): string {
  const want = { ar: ['ara'], ur: ['urd', 'ara'], fa: ['fas', 'ara'], en: ['eng'] }[
    language ?? 'ar'
  ] ?? ['ara'];
  const have = want.filter((l) => installed.includes(l));
  return (have.length ? have : installed.filter((l) => l !== 'osd').slice(0, 1)).join('+');
}

const headKey = (line: string) =>
  normalizeArabic(line)
    .replace(/[\d٠-٩۰-۹]+/g, '#')
    .replace(/[^\p{L}#]/gu, '');

/**
 * Running heads and page numbers: a first or last line that repeats (ignoring digits) on at least
 * half of the pages, or a last line that is only a number. Returns, per page, the text without
 * them, which is what search and Ask use; the page text itself is kept as printed.
 */
export function stripRunningHeads(pages: string[]): string[] {
  const lines = pages.map((p) => p.split('\n').filter((l) => l.trim()));
  const count = new Map<string, number>();
  for (const ls of lines)
    for (const l of new Set([ls[0], ls.at(-1)].filter(Boolean) as string[]).values()) {
      const k = headKey(l);
      if (k) count.set(k, (count.get(k) ?? 0) + 1);
    }
  const min = Math.max(2, Math.ceil(pages.length / 2));
  const repeated = (l: string | undefined) => !!l && (count.get(headKey(l)) ?? 0) >= min;
  const pageNo = (l: string | undefined) => !!l && /^[\s\d٠-٩۰-۹\-–—().]+$/.test(l);
  return lines.map((ls) => {
    const out = [...ls];
    if (repeated(out[0])) out.shift();
    while (out.length && (pageNo(out.at(-1)) || repeated(out.at(-1)))) out.pop();
    while (out.length && pageNo(out[0])) out.shift();
    return out.join('\n');
  });
}
