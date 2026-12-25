import type { MetadataRoute } from 'next';
import { LOCALES } from '@hl/shared';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
export const revalidate = 86400;

/** Home, library, books and surahs in every locale, with hreflang alternates. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.WEB_URL ?? 'http://localhost:3000';
  const paths = ['', '/library', '/quran', '/duas'];
  try {
    const res = await fetch(`${API_URL}/v1/books?limit=200`, { next: { revalidate } });
    const { items } = (await res.json()) as { items: { slug: string }[] };
    paths.push(...items.map((b) => `/book/${b.slug}`));
  } catch {
    // API unavailable at build time: the static paths are still listed.
  }
  for (let s = 1; s <= 114; s++) paths.push(`/quran/${s}`);
  return paths.map((p) => ({
    url: `${site}/en${p}`,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${site}/${l}${p}`])) },
  }));
}
