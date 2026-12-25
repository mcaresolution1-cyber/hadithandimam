import { notFound } from 'next/navigation';
import { isLocale, isRtl, translator, type Locale } from '@hl/shared';

export async function localeFrom(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return locale;
}

export function i18n(locale: Locale) {
  return {
    locale,
    t: translator(locale),
    dir: isRtl(locale) ? ('rtl' as const) : ('ltr' as const),
  };
}

/** Title in the UI locale with fallbacks (Urdu UI falls back to Arabic before English). */
export function pickTitle(
  t: { ar: string | null; en: string | null; ur: string | null },
  locale: Locale,
): { text: string; lang: string } {
  const order: Locale[] =
    locale === 'ur' ? ['ur', 'ar', 'en'] : locale === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  for (const l of order) if (t[l]) return { text: t[l]!, lang: l };
  return { text: '', lang: locale };
}
