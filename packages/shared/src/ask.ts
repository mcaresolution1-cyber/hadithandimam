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

/*
 * Cross-language term groups for Ask and search: one concept in English, Arabic (with and without
 * the article), Urdu and common Latin transliterations. The library's texts are Arabic and
 * English, so an Urdu or transliterated question ("namaz", "نماز", "salah") must reach the words
 * the texts use ("prayer", "الصلاة"). A curated glossary of standard religious vocabulary, not
 * generated text; extend it here.
 */
const GLOSSARY: string[][] = [
  [
    'prayer',
    'prayers',
    'pray',
    'salah',
    'salat',
    'salaat',
    'namaz',
    'namāz',
    'صلاة',
    'الصلاة',
    'صلوة',
    'نماز',
  ],
  ['knowledge', 'ilm', "'ilm", 'علم', 'العلم'],
  ['patience', 'patient', 'sabr', 'صبر', 'الصبر'],
  ['fasting', 'sawm', 'siyam', 'roza', 'صوم', 'الصوم', 'صيام', 'الصيام', 'روزہ', 'روزے'],
  [
    'charity',
    'alms',
    'sadaqa',
    'sadaqah',
    'zakat',
    'zakah',
    'صدقة',
    'الصدقة',
    'زكاة',
    'الزكاة',
    'صدقہ',
    'زکوٰۃ',
    'زکات',
  ],
  ['pilgrimage', 'hajj', 'حج', 'الحج'],
  ['oneness', 'unity', 'tawhid', 'tauhid', 'tawheed', 'توحيد', 'التوحيد', 'توحید'],
  ['intellect', 'aql', "'aql", 'عقل', 'العقل'],
  ['faith', 'belief', 'iman', 'eman', 'إيمان', 'الإيمان', 'ایمان'],
  ['repentance', 'tawba', 'tawbah', 'توبة', 'التوبة', 'توبہ'],
  ['supplication', 'dua', "du'a", 'doa', 'دعاء', 'الدعاء', 'دعا'],
  ['mercy', 'rahma', 'rahmah', 'رحمة', 'الرحمة', 'رحمت'],
  ['justice', 'adl', "'adl", 'عدل', 'العدل', 'انصاف'],
  ['truthfulness', 'truth', 'sidq', 'صدق', 'الصدق', 'سچ', 'سچائی'],
  ['parents', 'mother', 'father', 'walidayn', 'والدين', 'الوالدين', 'والدین'],
  ['death', 'mawt', 'موت', 'الموت'],
  ['paradise', 'heaven', 'jannah', 'janna', 'جنة', 'الجنة', 'جنت'],
  ['hell', 'fire', 'jahannam', 'nar', 'جهنم', 'النار', 'جہنم', 'دوزخ'],
  ['quran', "qur'an", 'koran', 'قرآن', 'القرآن'],
  ['god', 'allah', 'الله', 'اللہ', 'خدا'],
  ['imamate', 'imama', 'imamah', 'إمامة', 'الإمامة', 'امامت'],
  ['guardianship', 'wilaya', 'wilayah', 'ولاية', 'الولاية', 'ولایت'],
  ['marriage', 'nikah', 'نكاح', 'النكاح', 'نکاح', 'شادی'],
  [
    'purity',
    'purification',
    'tahara',
    'taharah',
    'wudu',
    'ablution',
    'طهارة',
    'الطهارة',
    'وضوء',
    'الوضوء',
    'طہارت',
    'وضو',
  ],
  ['humility', 'tawadu', 'تواضع', 'التواضع', 'عاجزی'],
  ['anger', 'ghadab', 'غضب', 'الغضب', 'غصہ'],
  ['backbiting', 'ghiba', 'ghibah', 'غيبة', 'الغيبة', 'غیبت'],
  ['jealousy', 'envy', 'hasad', 'حسد', 'الحسد'],
  ['trust', 'reliance', 'tawakkul', 'توكل', 'التوكل', 'توکل'],
  ['gratitude', 'thankfulness', 'shukr', 'شكر', 'الشكر', 'شکر'],
  ['sin', 'sins', 'dhanb', 'ذنب', 'الذنب', 'ذنوب', 'الذنوب', 'گناہ'],
  ['mosque', 'masjid', 'مسجد', 'المسجد'],
  ['friday', 'jumuah', "jumu'ah", 'jumma', 'جمعة', 'الجمعة', 'جمعہ'],
  ['importance', 'virtue', 'virtues', 'merit', 'excellence', 'fadl', 'فضل', 'اہمیت', 'فضیلت'],
  ['book', 'kitab', 'kitaab', 'كتاب', 'الكتاب', 'کتاب'],
  ['ali', 'علي', 'علی'],
];

const GROUP_OF = new Map<string, number>();
GLOSSARY.forEach((g, i) => {
  for (const w of g) for (const n of normalizeQuery(w).split(/\s+/)) if (n) GROUP_OF.set(n, i);
});

const isArabicScript = (w: string) => /[\u0600-\u06FF]/.test(w);
const NORM = GLOSSARY.map((g) => [...new Set(g.map((w) => normalizeQuery(w)).filter(Boolean))]);

/** A term and the other spellings of its concept (normalised), itself first. */
export function termVariants(term: string): string[] {
  const g = GROUP_OF.get(term);
  if (g === undefined) return [term];
  return [term, ...NORM[g]!.filter((w) => w !== term)];
}

/**
 * Keyword queries for a question: its own content words, then the same concepts in English and in
 * Arabic, so a question in Urdu or transliteration still finds Arabic and English texts.
 */
export function expandedQueries(text: string): string[] {
  const terms = contentTerms(text);
  const pick = (arabic: boolean) =>
    terms
      .map((t) => {
        const g = GROUP_OF.get(t);
        // Each group lists its usual English word first, then its usual Arabic word.
        if (g !== undefined) return NORM[g]!.find((w) => isArabicScript(w) === arabic) ?? '';
        return isArabicScript(t) === arabic ? t : '';
      })
      .filter(Boolean)
      .join(' ');
  return [...new Set([terms.join(' '), pick(false), pick(true)].filter((q) => q.trim()))];
}

/**
 * The answer without an AI model: for each passage, its sentence that best matches the question,
 * quoted word for word with its citation marker. Nothing is generated or paraphrased.
 */
export function extractiveAnswer(
  question: string,
  passages: { ref: number; text: string | null }[],
  max = 3,
): { quotes: string[]; cited: number[] } {
  const terms = contentTerms(question);
  const want = terms.flatMap((t) => termVariants(t));
  const score = (sentence: string) => {
    const words = new Set(normalizeQuery(sentence).split(/[^\p{L}\p{N}]+/u));
    return want.filter((w) => words.has(w) || words.has(`ال${w}`)).length;
  };
  const quotes: string[] = [];
  const cited: number[] = [];
  for (const p of passages) {
    if (quotes.length >= max) break;
    const text = (p.text ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const sentences = text.split(/(?<=[.!?؟۔])\s+/u).filter((x) => x.length > 20);
    const best = (sentences.length ? sentences : [text])
      .map((x, i) => ({ x, s: score(x), i }))
      .sort((a, b) => b.s - a.s || a.i - b.i)[0]!.x;
    const quote = best.length > 320 ? `${best.slice(0, 317).replace(/\s+\S*$/, '')}…` : best;
    quotes.push(`“${quote}” [S${p.ref}]`);
    cited.push(p.ref);
  }
  return { quotes, cited };
}
