import type { Locale } from '@hl/shared';

export const links = (locale: Locale) => ({
  home: `/${locale}`,
  library: (category?: string) => `/${locale}/library${category ? `/${category}` : ''}`,
  book: (slug: string) => `/${locale}/book/${slug}`,
  volume: (slug: string, vol: number) => `/${locale}/book/${slug}/${vol}`,
  chapter: (slug: string, p: { volume: number; section: number; chapter: number }) =>
    `/${locale}/book/${slug}/${p.volume}/${p.section}/${p.chapter}`,
  page: (slug: string, vol: number, page: number) => `/${locale}/book/${slug}/${vol}/page/${page}`,
  hadith: (id: number) => `/${locale}/hadith/${id}`,
  narrator: (id: number) => `/${locale}/narrator/${id}`,
  quran: (surah?: number, ayah?: number) =>
    `/${locale}/quran${surah ? `/${surah}${ayah ? `#ayah-${ayah}` : ''}` : ''}`,
  duas: (slug?: string) => `/${locale}/duas${slug ? `/${slug}` : ''}`,
  search: (q?: string) => `/${locale}/search${q ? `?q=${encodeURIComponent(q)}` : ''}`,
});
