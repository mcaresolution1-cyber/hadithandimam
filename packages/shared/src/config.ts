/**
 * Single place for the product name and other app-wide constants.
 * APP_NAME is read from the environment so the brand can change without code edits.
 */
export const DEFAULT_APP_NAME = 'Hadith Library';

export function appName(env: Record<string, string | undefined> = process.env): string {
  const name = env.APP_NAME?.trim();
  return name ? name : DEFAULT_APP_NAME;
}

export const LOCALES = ['en', 'ur', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const RTL_LOCALES: readonly Locale[] = ['ur', 'ar'];

export function isRtl(locale: string): boolean {
  return (RTL_LOCALES as readonly string[]).includes(locale);
}

export const API_VERSION = 'v1';
