import { createHash } from 'node:crypto';
import { normalizeArabic } from '@hl/shared';
import { DEV_LABEL } from './dev.js';
import type { BatchItem } from './provider.js';

export interface GlossaryTerm {
  termAr: string;
  preferredUr: string | null;
  preferredEn: string | null;
  notes: string | null;
}

export const TRANSLATION_LANGS = { ur: 'Urdu', en: 'English' } as const;
export type TranslationLang = keyof typeof TRANSLATION_LANGS;

/** Short, stable id of a glossary's content, stored with each machine translation. */
export function glossaryVersion(terms: GlossaryTerm[]) {
  const canonical = [...terms]
    .sort((a, b) => a.termAr.localeCompare(b.termAr))
    .map((t) => [t.termAr, t.preferredUr ?? '', t.preferredEn ?? '', t.notes ?? ''].join('\t'))
    .join('\n');
  return `g-${createHash('sha256').update(canonical).digest('hex').slice(0, 12)}`;
}

/** Glossary entries whose Arabic term appears in the text (after normalisation), longest first. */
export function relevantTerms(
  arabic: string,
  terms: GlossaryTerm[],
  lang: TranslationLang,
  max = 40,
) {
  const text = ` ${normalizeArabic(arabic)} `;
  return terms
    .filter((t) => (lang === 'ur' ? t.preferredUr : t.preferredEn))
    .filter((t) => text.includes(normalizeArabic(t.termAr)))
    .sort((a, b) => b.termAr.length - a.termAr.length)
    .slice(0, max);
}

export function translationSystemPrompt(lang: TranslationLang) {
  const name = TRANSLATION_LANGS[lang];
  return [
    `You translate classical Arabic hadith texts into ${name} for a Shia hadith library.`,
    'Translate directly from the Arabic' + (lang === 'ur' ? ', not through English.' : '.'),
    'Be faithful and complete: no commentary, explanation, summary or added words beyond what the grammar needs.',
    'Keep every honorific (for example عليه السلام, صلى الله عليه وآله) and render it as the glossary says.',
    'Transliterate the names of narrators in the chain consistently; do not translate names.',
    'Use the glossary renderings exactly where a glossary term occurs.',
    'Keep numbers and Quran quotations; mark Quran quotations with ﴿ ﴾ as in the source.',
    'Reply with JSON only: {"text": "<the translation>"}.',
  ].join('\n');
}

export function buildTranslationRequest(input: {
  key: string;
  arabic: string;
  lang: TranslationLang;
  glossary: GlossaryTerm[];
}): BatchItem {
  const terms = relevantTerms(input.arabic, input.glossary, input.lang);
  const glossary = terms.length
    ? 'Glossary (Arabic → required rendering):\n' +
      terms
        .map((t) => `- ${t.termAr} → ${input.lang === 'ur' ? t.preferredUr : t.preferredEn}`)
        .join('\n') +
      '\n\n'
    : '';
  return {
    key: input.key,
    system: translationSystemPrompt(input.lang),
    prompt: `${glossary}Arabic text:\n${input.arabic}`,
    json: true,
    temperature: 0.1,
  };
}

const SCRIPT: Record<TranslationLang, RegExp> = { ur: /[\u0600-\u06FF]/, en: /[A-Za-z]/ };

/** Validates a model reply; throws when it is not a usable translation. */
export function parseTranslation(reply: string, lang: TranslationLang) {
  let text: unknown;
  try {
    text = (JSON.parse(reply) as { text?: unknown }).text;
  } catch {
    throw new Error('Reply is not JSON');
  }
  if (typeof text !== 'string' || !text.trim()) throw new Error('Reply has no text');
  if (!SCRIPT[lang].test(text)) throw new Error(`Reply is not in ${TRANSLATION_LANGS[lang]}`);
  return text.trim();
}

/** What the dev fallback stores instead of a translation: the label and nothing invented. */
export function devTranslation(lang: TranslationLang) {
  return `${DEV_LABEL} (${TRANSLATION_LANGS[lang]})`;
}
