import { normalizeQuery } from './normalize.js';

/*
 * Pure helpers for citation-locked answers (spec §8.8). The model sees passages tagged [S1]…[Sn]
 * and must cite them inline; anything it cites that was not retrieved is removed before the
 * answer reaches a reader, and an answer left with no valid citation is treated as no answer.
 */

export type AskLang = 'ar' | 'ur' | 'en';

/** Letters Urdu uses and Arabic does not (Persian shares some; it is answered in Urdu script). */
const URDU = /[ٹڈڑںےۓہھگچپژکی]/u;
const ARABIC_SCRIPT = /[\u0600-\u06FF]/u;

/** The language to answer in, from the question's script and letters. */
export function detectLang(text: string): AskLang {
  if (!ARABIC_SCRIPT.test(text)) return 'en';
  return URDU.test(text) ? 'ur' : 'ar';
}

const RULING = [
  /\b(halal|haram|permissible|permitted|allowed|forbidden|fatwa|ruling|obligatory|wajib|makruh|mustahab|sinful)\b/i,
  /\b(is it|am i) (ok|okay|allowed)\b/i,
  /(جائز|ناجائز|حرام|حلال|فتو[یىي]ٰ?|واجب|مکروہ|مستحب|گناہ)/u,
  /(يجوز|حكم|مكروه|مستحب)/u,
];

/** Questions asking for a ruling get sources, never a ruling (spec: no fatwa mode). */
export function isRulingQuestion(text: string) {
  return RULING.some((r) => r.test(text));
}

/** Citation markers in an answer: [S1], [S2, S4], [S3][S5]. Returns the numbers in order. */
export function citationMarkers(answer: string): number[] {
  const out: number[] = [];
  for (const m of answer.matchAll(/\[(S\d+(?:\s*[,،;]\s*S?\d+)*)\]/g))
    for (const n of m[1]!.split(/\s*[,،;]\s*/)) out.push(Number(n.replace(/^S/, '')));
  return out;
}

export interface CitationCheck {
  /** The answer with unknown citations removed and lists rewritten as [S1][S2]. */
  text: string;
  /** Valid passage numbers, in order of first use. */
  cited: number[];
  /** Numbers the model cited that were not among the passages. */
  dropped: number[];
}

/**
 * Keeps only citations of passages that were retrieved (`valid` holds their numbers). Sentences
 * left without any citation are kept; the caller decides what to do when nothing valid remains.
 */
export function validateCitations(answer: string, valid: Iterable<number>): CitationCheck {
  const ok = new Set(valid);
  const cited: number[] = [];
  const dropped: number[] = [];
  const text = answer
    .replace(/\[(S\d+(?:\s*[,،;]\s*S?\d+)*)\]/g, (_m, inner: string) => {
      const nums = inner.split(/\s*[,،;]\s*/).map((n) => Number(n.replace(/^S/, '')));
      const keep = nums.filter((n) => ok.has(n));
      for (const n of nums) if (!ok.has(n) && !dropped.includes(n)) dropped.push(n);
      for (const n of keep) if (!cited.includes(n)) cited.push(n);
      return keep.map((n) => `[S${n}]`).join('');
    })
    .replace(/[ \t]+([.,،؛;:!?؟۔])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return { text, cited, dropped };
}

/** Key for the answer cache: the normalised question, its language and what was retrieved. */
export function askCacheKey(question: string, lang: AskLang, passageKeys: string[]) {
  return `${lang}|${normalizeQuery(question)}|${passageKeys.join(',')}`;
}

const STOP = new Set(
  (
    'a an and are as at be by did do does for from had has have how i in is it its me my of on or ' +
    'say said says the their them they this to was were what when where which who whom why will with ' +
    'you your about tell imam imams prophet hadith narrations narration should one can could would ' +
    'must may might shall any some much many our we us he she his her him there these those ' +
    'في من على عن إلى الى ما ماذا هل كيف لماذا هو هي الذي التي ذلك هذا هذه قال ' +
    'کیا کی کے کا میں سے پر اور ہے ہیں کو نے بارے کیسے کیوں یہ وہ'
  ).split(/\s+/),
);

/** Content words of a question, normalised, for lexical overlap. */
export function contentTerms(text: string) {
  return [
    ...new Set(
      normalizeQuery(text)
        .split(/[^\p{L}\p{N}]+/u)
        .filter((t) => t.length > 2 && !STOP.has(t)),
    ),
  ];
}
