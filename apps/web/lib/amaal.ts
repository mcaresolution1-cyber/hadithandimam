import type { Locale } from '@hl/shared';
import { api, load } from './api';
import { links } from './links';

/*
 * Amaal (devotional acts) by Hijri month, from Zad al-Maad by Allama Majlisi, which is arranged
 * by the months of the year. Each month is matched to its chapter by the month names in the
 * chapter titles, so the mapping comes from the book itself; a month whose chapter is not found
 * is left out rather than guessed. Taqibaat come from the duas imported from the same book.
 */
export interface AmaalLink {
  title: string;
  href: string;
}
export interface Amaal {
  byMonth: Record<number, AmaalLink[]>;
  everyMonth: AmaalLink | null;
  taqibat: AmaalLink[];
}

const BOOK = 'zad-al-maad';
// Arabic month names as they are written in the chapter titles, by month number.
const MONTH_WORDS: [number, RegExp][] = [
  [1, /محرم/],
  [2, /صفر/],
  [3, /ربيع الأول/],
  [4, /ربيع الثاني/],
  [5, /جمادى الأولى/],
  [6, /جمادى الثانية/],
  [7, /رجب/],
  [8, /شعبان/],
  [9, /رمضان/],
  [10, /شوال/],
  [11, /ذي القعدة/],
  [12, /ذي الحجة/],
];

export async function loadAmaal(locale: Locale): Promise<Amaal> {
  const L = links(locale);
  const empty: Amaal = { byMonth: {}, everyMonth: null, taqibat: [] };
  try {
    const book = await load(api.GET('/v1/books/{slug}', { params: { path: { slug: BOOK } } }));
    const vol = book.volumes[0];
    if (!vol) return empty;
    const v = await load(api.GET('/v1/volumes/{id}', { params: { path: { id: vol.id } } }));
    const out: Amaal = { byMonth: {}, everyMonth: null, taqibat: [] };
    for (const s of v.sections) {
      for (const c of s.chapters) {
        const title = c.title.ar ?? '';
        // Month chapters are the book's "bāb" chapters on a month's amaal.
        if (!/^الباب/.test(title)) continue;
        const href = L.chapter(BOOK, { volume: v.number, section: s.number, chapter: c.number });
        if (/كل شهر/.test(title)) {
          out.everyMonth = { title, href };
          continue;
        }
        if (!/أعمال|فضائل/.test(title)) continue;
        for (const [m, re] of MONTH_WORDS)
          if (re.test(title)) (out.byMonth[m] ??= []).push({ title, href });
      }
    }
    const duas = await load(api.GET('/v1/duas', { params: { query: { category: 'dua' } } }));
    out.taqibat = duas.items
      .filter((d) => d.slug.startsWith('taqib'))
      .map((d) => ({
        title:
          (locale === 'ar' ? d.title.ar : locale === 'ur' ? d.title.ur : d.title.en) ??
          d.title.ar ??
          d.slug,
        href: L.duas(d.slug),
      }));
    return out;
  } catch {
    return empty;
  }
}
