import { DEFAULT_LOCALE, LOCALES, type Locale } from '../config.js';
import { ar } from './ar.js';
import { en, type MessageKey, type Messages } from './en.js';
import { ur } from './ur.js';

export type { MessageKey, Messages };
export const MESSAGES: Record<Locale, Messages> = { en, ur, ar };

export function isLocale(x: string | undefined): x is Locale {
  return !!x && (LOCALES as readonly string[]).includes(x);
}

/** Translate a key, filling `{name}` placeholders. Falls back to English, then the key. */
export function t(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  let s = MESSAGES[locale]?.[key] ?? MESSAGES[DEFAULT_LOCALE][key] ?? key;
  if (vars)
    for (const [k, v] of Object.entries(vars))
      s = s.replaceAll(`{${k}}`, String(formatNumber(locale, v)));
  return s;
}

/** Bound translator for one locale. */
export const translator =
  (locale: Locale) => (key: MessageKey, vars?: Record<string, string | number>) =>
    t(locale, key, vars);

/** Numbers stay Western digits in English and use Arabic-Indic/Urdu digits in the RTL locales. */
export function formatNumber(locale: Locale, n: number | string): string {
  if (typeof n !== 'number') return n;
  return new Intl.NumberFormat(
    locale === 'ur' ? 'ur-PK-u-nu-arabext' : locale === 'ar' ? 'ar-u-nu-arab' : 'en',
  ).format(n);
}

/** Pick the best locale from an Accept-Language header. */
export function negotiateLocale(header: string | null | undefined): Locale {
  for (const part of (header ?? '').split(',')) {
    const tag = part.split(';')[0]!.trim().toLowerCase().slice(0, 2);
    if (isLocale(tag)) return tag;
  }
  return DEFAULT_LOCALE;
}
