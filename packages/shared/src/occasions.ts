import { hijriMonthDays, type HijriDate } from './hijri.js';

/*
 * Occasions of the Shia Hijri calendar, as they are commonly observed (the dates Mafatih
 * al-Jinan and Shia calendars give). Curated reference data: one row per occasion. For some
 * events the sources report more than one date; `otherReports` says so and the app shows it.
 * `day: 'last'` is the last day of the month, whatever its length.
 */
export type OccasionKind = 'wiladat' | 'shahadat' | 'eid' | 'night' | 'event';

export interface Occasion {
  id: string;
  month: number;
  day: number | 'last';
  kind: OccasionKind;
  name: { en: string; ur: string; ar: string };
  otherReports?: boolean;
}

export const OCCASIONS: readonly Occasion[] = [
  {
    id: 'ashura',
    month: 1,
    day: 10,
    kind: 'shahadat',
    name: {
      en: 'Ashura: martyrdom of Imam Husayn',
      ur: 'عاشورا: شہادت امام حسینؑ',
      ar: 'عاشوراء: استشهاد الإمام الحسين (ع)',
    },
  },
  {
    id: 'sajjad-shahadat',
    month: 1,
    day: 25,
    kind: 'shahadat',
    otherReports: true,
    name: {
      en: 'Martyrdom of Imam Zayn al-Abidin',
      ur: 'شہادت امام زین العابدینؑ',
      ar: 'استشهاد الإمام زين العابدين (ع)',
    },
  },
  {
    id: 'kazim-wiladat',
    month: 2,
    day: 7,
    kind: 'wiladat',
    otherReports: true,
    name: {
      en: 'Birth of Imam Musa al-Kazim',
      ur: 'ولادت امام موسیٰ کاظمؑ',
      ar: 'ولادة الإمام موسى الكاظم (ع)',
    },
  },
  {
    id: 'arbaeen',
    month: 2,
    day: 20,
    kind: 'event',
    name: { en: 'Arbaeen of Imam Husayn', ur: 'اربعین امام حسینؑ', ar: 'أربعين الإمام الحسين (ع)' },
  },
  {
    id: 'prophet-hasan-shahadat',
    month: 2,
    day: 28,
    kind: 'shahadat',
    name: {
      en: 'Passing of the Prophet and martyrdom of Imam Hasan',
      ur: 'وفات رسول اکرمؐ و شہادت امام حسنؑ',
      ar: 'وفاة النبي (ص) واستشهاد الإمام الحسن (ع)',
    },
  },
  {
    id: 'rida-shahadat',
    month: 2,
    day: 'last',
    kind: 'shahadat',
    name: {
      en: 'Martyrdom of Imam Ali al-Rida',
      ur: 'شہادت امام علی رضاؑ',
      ar: 'استشهاد الإمام علي الرضا (ع)',
    },
  },
  {
    id: 'askari-shahadat',
    month: 3,
    day: 8,
    kind: 'shahadat',
    name: {
      en: 'Martyrdom of Imam Hasan al-Askari',
      ur: 'شہادت امام حسن عسکریؑ',
      ar: 'استشهاد الإمام الحسن العسكري (ع)',
    },
  },
  {
    id: 'prophet-sadiq-wiladat',
    month: 3,
    day: 17,
    kind: 'wiladat',
    name: {
      en: 'Birth of the Prophet and Imam Jafar al-Sadiq',
      ur: 'ولادت رسول اکرمؐ و امام جعفر صادقؑ',
      ar: 'ولادة النبي (ص) والإمام جعفر الصادق (ع)',
    },
  },
  {
    id: 'askari-wiladat',
    month: 4,
    day: 8,
    kind: 'wiladat',
    otherReports: true,
    name: {
      en: 'Birth of Imam Hasan al-Askari',
      ur: 'ولادت امام حسن عسکریؑ',
      ar: 'ولادة الإمام الحسن العسكري (ع)',
    },
  },
  {
    id: 'zaynab-wiladat',
    month: 5,
    day: 5,
    kind: 'wiladat',
    name: { en: 'Birth of Sayyida Zaynab', ur: 'ولادت حضرت زینبؑ', ar: 'ولادة السيدة زينب (ع)' },
  },
  {
    id: 'fatima-shahadat',
    month: 6,
    day: 3,
    kind: 'shahadat',
    otherReports: true,
    name: {
      en: 'Martyrdom of Sayyida Fatima al-Zahra',
      ur: 'شہادت حضرت فاطمہ زہراؑ',
      ar: 'استشهاد السيدة فاطمة الزهراء (ع)',
    },
  },
  {
    id: 'fatima-wiladat',
    month: 6,
    day: 20,
    kind: 'wiladat',
    name: {
      en: 'Birth of Sayyida Fatima al-Zahra',
      ur: 'ولادت حضرت فاطمہ زہراؑ',
      ar: 'ولادة السيدة فاطمة الزهراء (ع)',
    },
  },
  {
    id: 'baqir-wiladat',
    month: 7,
    day: 1,
    kind: 'wiladat',
    otherReports: true,
    name: {
      en: 'Birth of Imam Muhammad al-Baqir',
      ur: 'ولادت امام محمد باقرؑ',
      ar: 'ولادة الإمام محمد الباقر (ع)',
    },
  },
  {
    id: 'hadi-shahadat',
    month: 7,
    day: 3,
    kind: 'shahadat',
    otherReports: true,
    name: {
      en: 'Martyrdom of Imam Ali al-Hadi',
      ur: 'شہادت امام علی نقیؑ',
      ar: 'استشهاد الإمام علي الهادي (ع)',
    },
  },
  {
    id: 'jawad-wiladat',
    month: 7,
    day: 10,
    kind: 'wiladat',
    name: {
      en: 'Birth of Imam Muhammad al-Jawad',
      ur: 'ولادت امام محمد تقیؑ',
      ar: 'ولادة الإمام محمد الجواد (ع)',
    },
  },
  {
    id: 'ali-wiladat',
    month: 7,
    day: 13,
    kind: 'wiladat',
    name: { en: 'Birth of Imam Ali', ur: 'ولادت امام علیؑ', ar: 'ولادة الإمام علي (ع)' },
  },
  {
    id: 'kazim-shahadat',
    month: 7,
    day: 25,
    kind: 'shahadat',
    name: {
      en: 'Martyrdom of Imam Musa al-Kazim',
      ur: 'شہادت امام موسیٰ کاظمؑ',
      ar: 'استشهاد الإمام موسى الكاظم (ع)',
    },
  },
  {
    id: 'mabath',
    month: 7,
    day: 27,
    kind: 'event',
    name: { en: "Mab'ath: the Prophet's mission", ur: 'عید مبعث', ar: 'المبعث النبوي الشريف' },
  },
  {
    id: 'husayn-wiladat',
    month: 8,
    day: 3,
    kind: 'wiladat',
    name: { en: 'Birth of Imam Husayn', ur: 'ولادت امام حسینؑ', ar: 'ولادة الإمام الحسين (ع)' },
  },
  {
    id: 'abbas-wiladat',
    month: 8,
    day: 4,
    kind: 'wiladat',
    name: { en: 'Birth of Abbas ibn Ali', ur: 'ولادت حضرت عباسؑ', ar: 'ولادة أبي الفضل العباس (ع)' },
  },
  {
    id: 'sajjad-wiladat',
    month: 8,
    day: 5,
    kind: 'wiladat',
    name: {
      en: 'Birth of Imam Zayn al-Abidin',
      ur: 'ولادت امام زین العابدینؑ',
      ar: 'ولادة الإمام زين العابدين (ع)',
    },
  },
  {
    id: 'mahdi-wiladat',
    month: 8,
    day: 15,
    kind: 'wiladat',
    name: { en: 'Birth of Imam al-Mahdi', ur: 'ولادت امام مہدیؑ', ar: 'ولادة الإمام المهدي (عج)' },
  },
  {
    id: 'hasan-wiladat',
    month: 9,
    day: 15,
    kind: 'wiladat',
    name: { en: 'Birth of Imam Hasan', ur: 'ولادت امام حسنؑ', ar: 'ولادة الإمام الحسن (ع)' },
  },
  {
    id: 'qadr-19',
    month: 9,
    day: 19,
    kind: 'night',
    name: { en: 'Night of Qadr (19th)', ur: 'شب قدر (۱۹)', ar: 'ليلة القدر (١٩)' },
  },
  {
    id: 'ali-shahadat',
    month: 9,
    day: 21,
    kind: 'shahadat',
    name: {
      en: 'Martyrdom of Imam Ali; Night of Qadr (21st)',
      ur: 'شہادت امام علیؑ؛ شب قدر (۲۱)',
      ar: 'استشهاد الإمام علي (ع)؛ ليلة القدر (٢١)',
    },
  },
  {
    id: 'qadr-23',
    month: 9,
    day: 23,
    kind: 'night',
    name: { en: 'Night of Qadr (23rd)', ur: 'شب قدر (۲۳)', ar: 'ليلة القدر (٢٣)' },
  },
  {
    id: 'fitr',
    month: 10,
    day: 1,
    kind: 'eid',
    name: { en: 'Eid al-Fitr', ur: 'عید الفطر', ar: 'عيد الفطر' },
  },
  {
    id: 'sadiq-shahadat',
    month: 10,
    day: 25,
    kind: 'shahadat',
    name: {
      en: 'Martyrdom of Imam Jafar al-Sadiq',
      ur: 'شہادت امام جعفر صادقؑ',
      ar: 'استشهاد الإمام جعفر الصادق (ع)',
    },
  },
  {
    id: 'rida-wiladat',
    month: 11,
    day: 11,
    kind: 'wiladat',
    name: {
      en: 'Birth of Imam Ali al-Rida',
      ur: 'ولادت امام علی رضاؑ',
      ar: 'ولادة الإمام علي الرضا (ع)',
    },
  },
  {
    id: 'jawad-shahadat',
    month: 11,
    day: 'last',
    kind: 'shahadat',
    name: {
      en: 'Martyrdom of Imam Muhammad al-Jawad',
      ur: 'شہادت امام محمد تقیؑ',
      ar: 'استشهاد الإمام محمد الجواد (ع)',
    },
  },
  {
    id: 'baqir-shahadat',
    month: 12,
    day: 7,
    kind: 'shahadat',
    name: {
      en: 'Martyrdom of Imam Muhammad al-Baqir',
      ur: 'شہادت امام محمد باقرؑ',
      ar: 'استشهاد الإمام محمد الباقر (ع)',
    },
  },
  {
    id: 'arafa',
    month: 12,
    day: 9,
    kind: 'event',
    name: { en: 'Day of Arafa', ur: 'روز عرفہ', ar: 'يوم عرفة' },
  },
  {
    id: 'adha',
    month: 12,
    day: 10,
    kind: 'eid',
    name: { en: 'Eid al-Adha', ur: 'عید الاضحیٰ', ar: 'عيد الأضحى' },
  },
  {
    id: 'hadi-wiladat',
    month: 12,
    day: 15,
    kind: 'wiladat',
    name: {
      en: 'Birth of Imam Ali al-Hadi',
      ur: 'ولادت امام علی نقیؑ',
      ar: 'ولادة الإمام علي الهادي (ع)',
    },
  },
  {
    id: 'ghadir',
    month: 12,
    day: 18,
    kind: 'eid',
    name: { en: 'Eid al-Ghadir', ur: 'عید غدیر', ar: 'عيد الغدير' },
  },
  {
    id: 'mubahala',
    month: 12,
    day: 24,
    kind: 'event',
    name: { en: 'Day of Mubahala', ur: 'روز مباہلہ', ar: 'يوم المباهلة' },
  },
];

/** Occasions on a Hijri date; `monthLength` resolves `day: 'last'`. */
export function occasionsOn(h: HijriDate, monthLength: number): Occasion[] {
  return OCCASIONS.filter(
    (o) => o.month === h.month && (o.day === 'last' ? h.day === monthLength : o.day === h.day),
  );
}

/** The next occasions from a Hijri date onwards (today included), with their local dates. */
export function upcomingOccasions(
  from: Date,
  offset: number,
  count: number,
  toH: (d: Date, o: number) => HijriDate,
): { occasion: Occasion; date: Date; hijri: HijriDate }[] {
  const out: { occasion: Occasion; date: Date; hijri: HijriDate }[] = [];
  let h = toH(from, offset);
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let i = 0; i < 13 && out.length < count; i++) {
    const days = hijriMonthDays(h.year, h.month, offset);
    days.forEach((d, idx) => {
      if (d < start) return;
      const hd = { year: h.year, month: h.month, day: idx + 1 };
      for (const o of occasionsOn(hd, days.length)) out.push({ occasion: o, date: d, hijri: hd });
    });
    h =
      h.month === 12
        ? { year: h.year + 1, month: 1, day: 1 }
        : { ...h, month: h.month + 1, day: 1 };
  }
  return out.slice(0, count);
}
