import { z } from 'zod';
import type { Locale } from './config.js';

/** Citation metadata attached to every chunk, AI answer and "copy with citation". */
export const citationSchema = z.object({
  book: z.string().min(1),
  bookSlug: z.string().optional(),
  volume: z.number().int().positive().optional(),
  section: z.string().optional(),
  chapter: z.string().optional(),
  page: z.number().int().positive().optional(),
  hadithNo: z.number().int().positive().optional(),
  url: z.string().optional(),
});
export type Citation = z.infer<typeof citationSchema>;

const LABELS: Record<Locale, { vol: string; page: string; hadith: string; sep: string }> = {
  en: { vol: 'Vol.', page: 'p.', hadith: '#', sep: ' › ' },
  ur: { vol: 'جلد', page: 'صفحہ', hadith: 'حدیث', sep: ' ‹ ' },
  ar: { vol: 'ج', page: 'ص', hadith: 'ح', sep: ' ‹ ' },
};

/** "Al-Kafi › Vol. 2 › Kitab al-Iman › Chapter 1 › #3" (localised). */
export function formatCitation(c: Citation, locale: Locale = 'en'): string {
  const l = LABELS[locale];
  const parts: string[] = [c.book];
  if (c.volume !== undefined) parts.push(`${l.vol} ${c.volume}`);
  if (c.section) parts.push(c.section);
  if (c.chapter) parts.push(c.chapter);
  if (c.page !== undefined) parts.push(`${l.page} ${c.page}`);
  if (c.hadithNo !== undefined)
    parts.push(locale === 'en' ? `${l.hadith}${c.hadithNo}` : `${l.hadith} ${c.hadithNo}`);
  return parts.join(l.sep);
}

/** Text placed on the clipboard by "copy with citation". */
export function withCitation(text: string, c: Citation, locale: Locale = 'en'): string {
  const ref = formatCitation(c, locale);
  return c.url ? `${text}\n\n— ${ref}\n${c.url}` : `${text}\n\n— ${ref}`;
}
