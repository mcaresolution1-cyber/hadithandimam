import { cookies } from 'next/headers';
import { z } from 'zod';
import { readingVars } from './reading-vars';

/** Reading preferences live in a cookie so the server renders the right theme and sizes (no flash). */
export const PREFS_COOKIE = 'hl_prefs';

export const prefsSchema = z.object({
  theme: z.enum(['auto', 'light', 'sepia', 'dark']).catch('light'),
  langs: z
    .array(z.enum(['ar', 'ur', 'en']))
    .min(1)
    .catch(['ar', 'ur', 'en']),
  view: z.enum(['stacked', 'parallel', 'interlinear', 'single']).catch('stacked'),
  scale: z.number().min(0.7).max(1.6).catch(1),
  /** Per-language sizes on top of `scale`, and line spacing. */
  scaleAr: z.number().min(0.7).max(1.6).catch(1),
  scaleUr: z.number().min(0.7).max(1.6).catch(1),
  scaleEn: z.number().min(0.7).max(1.6).catch(1),
  leading: z.number().min(0.85).max(1.4).catch(1),
  urduFont: z.enum(['nastaliq', 'naskh']).catch('nastaliq'),
  script: z.enum(['uthmani', 'indopak']).catch('uthmani'),
  /** The chain of narrators: behind "show chain" (default), always open, or not shown. */
  isnad: z.enum(['collapsed', 'open', 'hidden']).catch('collapsed'),
  /** Transliteration under duas, ziyarat and Quran words. */
  translit: z.boolean().catch(true),
});
export type Prefs = z.infer<typeof prefsSchema>;
export const DEFAULT_PREFS: Prefs = prefsSchema.parse({});

export function parsePrefs(raw: string | undefined): Prefs {
  try {
    return prefsSchema.parse(raw ? JSON.parse(raw) : {});
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function getPrefs(): Promise<Prefs> {
  return parsePrefs((await cookies()).get(PREFS_COOKIE)?.value);
}

/** Attributes for <html>: theme, Urdu font and text scale. */
export function htmlPrefs(p: Prefs) {
  return {
    'data-theme': p.theme === 'auto' ? undefined : p.theme,
    'data-urdu-font': p.urduFont,
    'data-langs': p.langs.join(' '),
    'data-view': p.view,
    'data-isnad': p.isnad,
    'data-translit': p.translit ? 'on' : 'off',
    style: readingVars(p),
  };
}
