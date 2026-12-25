import { sql, type Db } from '@hl/db';

/*
 * Names in every script the app is read in. Books and authors come from different sources:
 * Thaqalayn gives English names only, BooksCollection and the PDF books Arabic only, so the
 * library mixed scripts. This step fills what is missing, never overwriting a stored value:
 *
 * - book titles in Urdu: the Arabic title in Urdu spelling (ي→ی, ك→ک, ه→ہ, ة→ۃ). A title is a
 *   proper name, so this changes the script, not the words. Section and chapter titles are
 *   phrases that need translation and are left to the translation pipeline.
 * - author names in Arabic, English and Urdu, from the standard names of these scholars below
 *   (curated reference data: one row per person, matched on the name a source stored).
 *
 * Idempotent: a second run changes nothing.
 */

/** Arabic text in Urdu spelling. Harakat are kept; tatweel is dropped. */
export function urduSpelling(ar: string): string {
  return ar
    .replace(/\u0640/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ۃ')
    .replace(/ه/g, 'ہ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface AuthorName {
  /** Matched against the stored English and Arabic names. */
  match: RegExp;
  ar: string;
  en: string;
}

/** Standard names of the authors in the library (Arabic as in the books, English as Thaqalayn). */
export const AUTHOR_NAMES: AuthorName[] = [
  {
    match: /kulayni|الكليني/i,
    ar: 'محمد بن يعقوب الكليني',
    en: 'Shaykh Muhammad b. Yaqub al-Kulayni',
  },
  { match: /muhsini|المحسني/i, ar: 'محمد آصف المحسني', en: 'Shaykh Muhammad Asif al-Muhsini' },
  {
    match: /ali b\. babawayh|علي بن الحسين بن بابويه/i,
    ar: 'علي بن الحسين بن بابويه القمي',
    en: 'Ali b. Babawayh al-Qummi',
  },
  {
    match: /saduq|الصدوق/i,
    ar: 'الشيخ الصدوق محمد بن علي بن بابويه القمي',
    en: 'Shaykh Muhammad b. Ali al-Saduq',
  },
  {
    match: /mufid|المفيد/i,
    ar: 'الشيخ المفيد محمد بن محمد بن النعمان',
    en: 'Shaykh Muhammad b. Muhammad al-Mufid',
  },
  {
    match: /ghadairi|الغضائري/i,
    ar: 'أبو الحسين أحمد بن الحسين الغضائري',
    en: 'Abu al-Husayn Ahmad b. al-Husayn al-Ghadairi',
  },
  {
    match: /numani|النعماني/i,
    ar: 'محمد بن إبراهيم النعماني',
    en: 'Abu Abd Allah Muhammad b. Ibrahim al-Numani',
  },
  {
    match: /ja[’']?far b\. muhammad al-qummi|قولويه/i,
    ar: 'جعفر بن محمد بن قولويه القمي',
    en: 'Shaykh Jafar b. Muhammad al-Qummi',
  },
  {
    match: /tusi|الطوسي/i,
    ar: 'الشيخ الطوسي محمد بن الحسن',
    en: 'Shaykh Muhammad b. al-Hasan al-Tusi',
  },
  { match: /ahwazi|الأهوازي/i, ar: 'الحسين بن سعيد الأهوازي', en: 'Husayn b. Said al-Ahwazi' },
  { match: /sharif al-radi|الشريف الرضي/i, ar: 'الشريف الرضي', en: 'al-Sharif al-Radi' },
  {
    match: /zayn al-abidin|زين العابدين/i,
    ar: 'منسوب إلى الإمام زين العابدين (ع)',
    en: 'attributed to Imam Zayn al-Abidin (a.s)',
  },
  {
    match: /hurr al-amili|الحر العاملي/i,
    ar: 'محمد بن الحسن الحر العاملي',
    en: 'Shaykh Muhammad b. al-Hasan al-Hurr al-Amili',
  },
  { match: /majlisi|المجلسي/i, ar: 'محمد باقر المجلسي', en: 'Allama Muhammad Baqir al-Majlisi' },
  {
    match: /tabrisi|الطبرسي/i,
    ar: 'أبو منصور أحمد بن علي الطبرسي',
    en: 'Abu Mansur Ahmad b. Ali al-Tabrisi',
  },
  {
    match: /kashani|الكاشاني|محمد محسن المعروف/i,
    ar: 'محمد محسن الفيض الكاشاني',
    en: 'Muhammad Muhsin al-Fayd al-Kashani',
  },
  {
    match: /astarabadi|الإسترابادي/i,
    ar: 'محمد أمين الإسترابادي',
    en: 'Muhammad Amin al-Astarabadi',
  },
  { match: /shu[’']?ba|ابن شعبة/i, ar: 'ابن شعبة الحراني', en: 'Ibn Shuba al-Harrani' },
  { match: /mufaddal|المفضل بن عمر/i, ar: 'المفضل بن عمر الجعفي', en: 'al-Mufaddal b. Umar' },
  {
    match: /al-rida|علي بن موسى الرضا/i,
    ar: 'الإمام علي بن موسى الرضا (ع)',
    en: 'Imam Ali b. Musa al-Rida (a.s)',
  },
  { match: /turayhi|الطريحي/i, ar: 'فخر الدين الطريحي', en: 'Shaykh Fakhr al-Din al-Turayhi' },
];

export function authorNameFor(stored: { ar: string | null; en: string | null }) {
  const hay = `${stored.en ?? ''} ${stored.ar ?? ''}`;
  return AUTHOR_NAMES.find((a) => a.match.test(hay)) ?? null;
}

export interface NamesStats {
  bookTitlesUr: number;
  authorsFilled: number;
  authorsUnknown: string[];
}

export async function fillNames(db: Db, log: (m: string) => void = () => {}): Promise<NamesStats> {
  const books = (await db.execute(
    sql`select id, title_ar from books where title_ur is null and coalesce(title_ar, '') <> ''`,
  )) as unknown as { id: number; title_ar: string }[];
  for (const b of books)
    await db.execute(
      sql`update books set title_ur = ${urduSpelling(b.title_ar)} where id = ${b.id}`,
    );

  const authors = (await db.execute(
    sql`select id, name_ar, name_en, name_ur from authors
        where name_ar is null or name_en is null or name_ur is null`,
  )) as unknown as {
    id: number;
    name_ar: string | null;
    name_en: string | null;
    name_ur: string | null;
  }[];
  let filled = 0;
  const unknown: string[] = [];
  for (const a of authors) {
    const known = authorNameFor({ ar: a.name_ar, en: a.name_en });
    const ar = a.name_ar ?? known?.ar ?? null;
    const en = a.name_en ?? known?.en ?? null;
    const ur = a.name_ur ?? (ar ? urduSpelling(ar) : null);
    if (!known && !a.name_ar) unknown.push(a.name_en ?? String(a.id));
    if (ar === a.name_ar && en === a.name_en && ur === a.name_ur) continue;
    await db.execute(
      sql`update authors set name_ar = ${ar}, name_en = ${en}, name_ur = ${ur} where id = ${a.id}`,
    );
    filled++;
  }
  log(`[names] ${books.length} Urdu book titles, ${filled} authors completed`);
  if (unknown.length) log(`[names] no standard name for: ${unknown.join('; ')}`);
  return { bookTitlesUr: books.length, authorsFilled: filled, authorsUnknown: unknown };
}
