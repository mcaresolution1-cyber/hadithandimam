import type { Locale } from '@hl/shared';

export const links = (locale: Locale) => ({
  home: `/${locale}`,
  library: (category?: string) => `/${locale}/library${category ? `/${category}` : ''}`,
  book: (slug: string) => `/${locale}/book/${slug}`,
  volume: (slug: string, vol: number) => `/${locale}/book/${slug}/${vol}`,
  chapter: (slug: string, p: { volume: number; section: number; chapter: number }) =>
    `/${locale}/book/${slug}/${p.volume}/${p.section}/${p.chapter}`,
  page: (slug: string, vol: number, page: number) => `/${locale}/book/${slug}/${vol}/page/${page}`,
  pdf: (id: number, page?: number) => `/${locale}/pdf/${id}${page ? `?page=${page}` : ''}`,
  hadith: (id: number) => `/${locale}/hadith/${id}`,
  narrator: (id: number) => `/${locale}/narrator/${id}`,
  narrators: () => `/${locale}/narrators`,
  pdfs: () => `/${locale}/pdfs`,
  explore: () => `/${locale}/explore`,
  settings: () => `/${locale}/settings`,
  quran: (surah?: number, ayah?: number) =>
    `/${locale}/quran${surah ? `/${surah}${ayah ? `#ayah-${ayah}` : ''}` : ''}`,
  duas: (slug?: string) => `/${locale}/duas${slug ? `/${slug}` : ''}`,
  dictionary: (word?: string) =>
    `/${locale}/dictionary${word ? `/${encodeURIComponent(word)}` : ''}`,
  search: (q?: string) => `/${locale}/search${q ? `?q=${encodeURIComponent(q)}` : ''}`,
});

/** Platform-neutral target from the API (bookmarks, progress, history) to a web path. */
export interface Target {
  book?: string;
  volume?: number;
  section?: number;
  chapter?: number;
  page?: number;
  /** A PDF page: open the PDF reader. */
  pdf?: number;
  hadith?: number;
  surah?: number;
  ayah?: number;
  dua?: string;
  /** Dictionary word. */
  word?: string;
}

export function hrefOf(locale: Locale, t: Target): string {
  const L = links(locale);
  if (t.hadith) return L.hadith(t.hadith);
  if (t.surah) return L.quran(t.surah, t.ayah);
  if (t.dua) return L.duas(t.dua);
  if (t.word) return L.dictionary(t.word);
  if (t.pdf) return L.pdf(t.pdf, t.page);
  if (t.book && t.page != null) return L.page(t.book, t.volume ?? 1, t.page);
  if (t.book && t.chapter != null && t.section != null)
    return L.chapter(t.book, { volume: t.volume ?? 1, section: t.section, chapter: t.chapter });
  if (t.book) return L.book(t.book);
  return L.home;
}
