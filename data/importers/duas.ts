import { sql, type Db } from '@hl/db';
import { urduSpelling } from './names.js';

/**
 * Duas and ziyarat from a cleared book already in the library: the Miftah al-Jinan appendix
 * printed with Zad al-Maad (ʿAllama Majlisi), BooksCollection, MIT. Each heading of the appendix
 * whose title names a dua, munajat, taʿqib or ziyara becomes one entry; its text is the book's
 * own pages, verbatim, one segment per paragraph. Commentary (شرح), remedies and khatm
 * instructions are left out: they are not prayers to recite. Nothing is written by hand except
 * the English names of well-known duas below (standard names, matched on the Arabic title);
 * other entries have no English title and show the Arabic one.
 *
 * Idempotent: entries are keyed by slug and updated in place; nothing else is touched.
 */
const BOOK = 'zad-al-maad';
const APPENDIX = 'كتاب مفتاح الجنان';

const INCLUDE = /(دعاء|الدعاء|مناجاة|المناجاة|زيارة|الزيارة|تعقيب|التعقيبات)/;
const EXCLUDE = /^(شرح|ختم|اذن|آداب|و هذه طريقة)/;

/** Standard English names, matched on the Arabic title (after brackets are removed). */
const ENGLISH: [RegExp, string][] = [
  [/تعقيبات صلاة الصبح/, 'Taʿqibat after the Fajr prayer'],
  [/تعقيب صلاة العصر/, 'Taʿqib after the ʿAsr prayer'],
  [/تعقيب صلاة العشاء/, 'Taʿqib after the ʿIshaʾ prayer'],
  [/التعقيبات المشتركة/, 'Taʿqibat after every obligatory prayer'],
  [/دعاء الصباح/, 'Dua al-Sabah'],
  [/دعاء المشلول/, 'Dua al-Mashlul'],
  [/دعاء العشرات/, 'Dua al-ʿAsharat'],
  [/دعاء السمات|دُعَاءُ السِّمَاتِ/, 'Dua al-Simat'],
  [/دعاء الاثني عشر إماما/, 'Dua of the Twelve Imams (Khwaja Nasir)'],
  [/مناجاة التائبين/, 'Munajat al-Taʾibin (the Repenters)'],
  [/مناجاة الشاكين/, 'Munajat al-Shakin (the Complainers)'],
  [/مناجاة الخائفين/, 'Munajat al-Khaʾifin (the Fearful)'],
  [/مناجاة الراجين/, 'Munajat al-Rajin (the Hopeful)'],
  [/مناجاة الرّاغبين|مناجاة الراغبين/, 'Munajat al-Raghibin (the Beseechers)'],
  [/مناجاة الشّاكرين|مناجاة الشاكرين/, 'Munajat al-Shakirin (the Thankful)'],
  [/مناجاة المطيعين/, 'Munajat al-Mutiʿin (the Obedient)'],
  [/مناجاة المريدين/, 'Munajat al-Muridin (the Devotees)'],
  [/مناجاة المحبّين|مناجاة المحبين/, 'Munajat al-Muhibbin (the Lovers)'],
  [/مناجاة المتوسلين/, 'Munajat al-Mutawassilin (those who seek a means)'],
  [/مناجاة المفتقرين/, 'Munajat al-Muftaqirin (the Needy)'],
  [/مناجاة العارفين/, 'Munajat al-ʿArifin (the Knowers)'],
  [/مناجاة الذاكرين/, 'Munajat al-Dhakirin (those who remember)'],
  [/مناجاة المعتصمين/, 'Munajat al-Muʿtasimin (those who hold fast)'],
  [/مناجاة الزاهدين/, 'Munajat al-Zahidin (the Abstinent)'],
  [/دعاء المجير/, 'Dua al-Mujir'],
  [/دعاء اعتصام السيفي/, 'Dua Iʿtisam al-Sayfi'],
  [/دعاء العديلة الكبير/, 'Dua al-ʿAdila (long)'],
  [/دعاء العديلة الصغير/, 'Dua al-ʿAdila (short)'],
  [/^أيضا مناجاة الإمام أمير المؤمنين/, 'Another Munajat of Imam ʿAli'],
  [/^مناجاة الإمام أمير المؤمنين/, 'Munajat of Imam ʿAli'],
  [/ناد عليا/, 'Dua Nadi ʿAliyyan'],
  [/دعاء الجوشن الكبير/, 'Dua al-Jawshan al-Kabir'],
  [/دعاء الجوشن الصغير/, 'Dua al-Jawshan al-Saghir'],
  [/دعاء القاموس الكبير/, 'Dua al-Qamus al-Kabir'],
  [/دعاء تربة الإمام الحسين عليه السلام للمريض/, 'Dua with the turba of Imam Husayn for the sick'],
  [/دعاء تربة أبي عبد/, 'Dua of the turba of Imam Husayn'],
  [/الزيارة المخصوصة للإمام أمير المؤمنين .* الغدير/, 'Ziyarat of Imam ʿAli on the day of Ghadir'],
  [/زيارة الإمام أمير المؤمنين .* المبعث/, 'Ziyarat of Imam ʿAli on the day of the Mabʿath'],
  [/الزيارة المفجعة/, 'Ziyarat al-Mufjiʿa of Imam Husayn'],
  [/الزيارة الجامعة الصغيرة/, 'Ziyarat al-Jamiʿa al-Saghira'],
  [/زيارة الإمام الحسين المخصوصة في عيدي/, 'Ziyarat of Imam Husayn on the two ʿEids'],
  [/الزيارة المخصوصة في أول رجب/, 'Ziyarat of Imam Husayn on 1 Rajab and 15 Shaʿban'],
  [/الزيارة المخصوصة لليالي القدر/, 'Ziyarat of Imam Husayn on the Nights of Qadr'],
  [/زيارة الإمام الجواد/, 'Ziyarat of Imam al-Jawad'],
  [/زيارة حكيمة خاتون/, 'Ziyarat of Hakima Khatun'],
  [/زيارة نرجس خاتون/, 'Ziyarat of Narjis Khatun'],
  [/كيفية زيارة الإمام الرضا/, 'Ziyarat of Imam al-Rida'],
  [/زيارة شاه عبد العظيم/, 'Ziyarat of Shah ʿAbd al-ʿAzim'],
  [/الدعاء المشهور بباب الفرج/, 'Dua Bab al-Faraj'],
  [/دعاء سريع الإجابة/, 'Dua Sariʿ al-Ijaba'],
];

const MARKS = /[\u064B-\u065F\u0670]/g;
/** Title without editorial brackets, trailing colon, or the ordinal of a munajat. */
export function cleanDuaTitle(t: string): string {
  return t
    .replace(/[[\]«»]/g, '')
    .replace(/[:،,.]\s*$/, '')
    .replace(/^(المناجاة )?[^:\s]+(\s[^:\s]+)?:\s*(?=مناجاة)/, '')
    .trim();
}

export function englishDuaTitle(ar: string): string | null {
  const plain = ar.replace(MARKS, '');
  return ENGLISH.find(([re]) => re.test(ar) || re.test(plain))?.[1] ?? null;
}

/** Whether an appendix chapter is a prayer to recite. */
export function isDuaChapter(title: string): 'dua' | 'ziyarat' | null {
  const t = cleanDuaTitle(title).replace(MARKS, '');
  if (EXCLUDE.test(t) || !INCLUDE.test(t)) return null;
  return /زيارة|الزيارة/.test(t) ? 'ziyarat' : 'dua';
}

/** The book's text cut at its "## " headings, each unit with its paragraphs and first page. */
export function headedUnits(
  pages: { page_no: number; text_ar: string }[],
): { title: string; page: number; paragraphs: string[] }[] {
  const units: { title: string; page: number; paragraphs: string[] }[] = [];
  for (const p of pages)
    for (const block of p.text_ar.split(/\n\s*\n/)) {
      const text = block.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (text.startsWith('#')) {
        units.push({ title: text.replace(/^#+\s*/, ''), page: Number(p.page_no), paragraphs: [] });
      } else units.at(-1)?.paragraphs.push(text);
    }
  return units;
}

export async function importDuas(
  db: Db,
  opts: { log?: (m: string) => void } = {},
): Promise<{ duas: number; ziyarat: number; skipped: number }> {
  const log = opts.log ?? (() => {});
  const book = (
    (await db.execute(
      sql`select b.id, b.source_id from books b join sources s on s.id = b.source_id
          where b.slug = ${BOOK} and s.permission_status = 'cleared'`,
    )) as unknown as { id: number; source_id: number }[]
  )[0];
  if (!book) {
    log(`[duas] ${BOOK} is not in the library (or not cleared); run import bookscollection`);
    return { duas: 0, ziyarat: 0, skipped: 0 };
  }
  // Units are the "## " headings inside the page text: a chapter row spans whole pages, so two
  // prayers sharing a page would bleed into each other.
  const pages = (await db.execute(
    sql`select page_no, text_ar from book_pages where book_id = ${book.id} order by page_no`,
  )) as unknown as { page_no: number; text_ar: string }[];
  const units = headedUnits(pages);
  const start = units.findIndex((u) => u.title.includes(APPENDIX));
  if (start < 0) {
    log('[duas] the Miftah al-Jinan appendix was not found');
    return { duas: 0, ziyarat: 0, skipped: 0 };
  }
  const counts = { duas: 0, ziyarat: 0, skipped: 0 };
  const seen = new Map<string, number>();
  for (const u of units.slice(start + 1)) {
    const kind = isDuaChapter(u.title);
    const segments = u.paragraphs.map((ar) => ({ ar }));
    if (!kind || !segments.length) {
      counts.skipped++;
      continue;
    }
    const titleAr = cleanDuaTitle(u.title);
    const titleEn = englishDuaTitle(titleAr);
    let slug = slugify(titleEn ?? `zad-al-maad-${u.page}`);
    const n = (seen.get(slug) ?? 0) + 1;
    seen.set(slug, n);
    if (n > 1) slug = `${slug}-${n}`;
    await db.execute(
      sql`insert into duas (slug, title_ar, title_en, title_ur, category, source_id, segments, external_ids)
          values (${slug}, ${titleAr}, ${titleEn}, ${urduSpelling(titleAr)}, ${kind}, ${book.source_id},
                  ${JSON.stringify(segments)}::jsonb,
                  ${JSON.stringify({ book: BOOK, page: u.page })}::jsonb)
          on conflict (slug) do update set title_ar = excluded.title_ar, title_en = excluded.title_en,
            title_ur = excluded.title_ur, category = excluded.category, source_id = excluded.source_id,
            segments = excluded.segments, external_ids = excluded.external_ids`,
    );
    if (kind === 'dua') counts.duas++;
    else counts.ziyarat++;
  }
  log(`[duas] ${counts.duas} duas, ${counts.ziyarat} ziyarat, ${counts.skipped} chapters skipped`);
  return counts;
}

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ʿʾ']/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
