/*
 * Hijri dates from the platform's Umm al-Qura calendar (ICU, in every modern browser and Node),
 * with an offset in days for places that follow local moon sighting: a month that starts a day
 * later there is offset -1. No tables or network are needed.
 */

export interface HijriDate {
  year: number;
  /** 1 = Muharram … 12 = Dhu al-Hijja. */
  month: number;
  day: number;
}

export const HIJRI_MONTHS: Record<'en' | 'ur' | 'ar', readonly string[]> = {
  en: [
    'Muharram',
    'Safar',
    'Rabi al-Awwal',
    'Rabi al-Thani',
    'Jumada al-Ula',
    'Jumada al-Thaniya',
    'Rajab',
    "Sha'ban",
    'Ramadan',
    'Shawwal',
    "Dhu al-Qa'da",
    'Dhu al-Hijja',
  ],
  ur: [
    'محرم',
    'صفر',
    'ربیع الاول',
    'ربیع الثانی',
    'جمادی الاولیٰ',
    'جمادی الثانیہ',
    'رجب',
    'شعبان',
    'رمضان',
    'شوال',
    'ذی القعدہ',
    'ذی الحجہ',
  ],
  ar: [
    'محرم',
    'صفر',
    'ربيع الأول',
    'ربيع الثاني',
    'جمادى الأولى',
    'جمادى الآخرة',
    'رجب',
    'شعبان',
    'رمضان',
    'شوال',
    'ذو القعدة',
    'ذو الحجة',
  ],
};

const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const DAY = 86_400_000;

/** Midnight UTC of the local calendar day of `d`, so the Hijri day follows the reader's date. */
function localDay(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

/** The Hijri date of a (local) day, shifted by `offset` days for local moon sighting. */
export function toHijri(date: Date, offset = 0): HijriDate {
  const d = new Date(localDay(date).getTime() + offset * DAY);
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

/** Local dates (midnight) of every day of a Hijri month, in order. */
export function hijriMonthDays(year: number, month: number, offset = 0): Date[] {
  // Start from a day known to be before the month (about 30 days per month from 1 Muharram 1 AH
  // is too coarse); step back from a nearby estimate until the month changes, then walk forward.
  const estimate = new Date(
    Date.UTC(622, 6, 16) + ((year - 1) * 354.367 + (month - 1) * 29.53) * DAY,
  );
  let d = new Date(estimate.getUTCFullYear(), estimate.getUTCMonth(), estimate.getUTCDate() + 20);
  const cmp = (h: HijriDate) => h.year * 12 + h.month - (year * 12 + month);
  while (cmp(toHijri(d, offset)) >= 0)
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 10);
  while (cmp(toHijri(d, offset)) < 0) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  const days: Date[] = [];
  while (cmp(toHijri(d, offset)) === 0) {
    days.push(d);
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return days;
}

export function formatHijri(h: HijriDate, lang: 'en' | 'ur' | 'ar'): string {
  const month = HIJRI_MONTHS[lang][h.month - 1];
  const digits = (n: number) =>
    lang === 'en'
      ? String(n)
      : String(n).replace(/\d/g, (c) => (lang === 'ur' ? '۰۱۲۳۴۵۶۷۸۹' : '٠١٢٣٤٥٦٧٨٩')[Number(c)]!);
  return lang === 'en'
    ? `${h.day} ${month} ${h.year} AH`
    : `${digits(h.day)} ${month} ${digits(h.year)} ${lang === 'ur' ? 'ہجری' : 'هـ'}`;
}
