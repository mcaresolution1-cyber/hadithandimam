/**
 * Editorial metadata for Thaqalayn books. The API gives each volume as a separate "book" with
 * English names only; this map groups volumes into one book and adds the Arabic title and our
 * category. Ids not listed here are still imported, with a slug derived from the English name.
 */
export interface ThaqalaynBookMeta {
  slug: string;
  volume: number;
  titleAr: string;
  category: 'hadith' | 'rijal' | 'akhlaq';
}

const kafi = (v: number): ThaqalaynBookMeta => ({
  slug: 'al-kafi',
  volume: v,
  titleAr: 'الكافي',
  category: 'hadith',
});

export const THAQALAYN_BOOKS: Record<number, ThaqalaynBookMeta> = {
  1: kafi(1),
  2: kafi(2),
  3: kafi(3),
  4: kafi(4),
  5: kafi(5),
  6: kafi(6),
  7: kafi(7),
  8: kafi(8),
  9: {
    slug: 'mujam-al-ahadith-al-mutabara',
    volume: 1,
    titleAr: 'معجم الأحاديث المعتبرة',
    category: 'hadith',
  },
  10: { slug: 'al-khisal', volume: 1, titleAr: 'الخصال', category: 'hadith' },
  11: { slug: 'uyun-akhbar-al-rida', volume: 1, titleAr: 'عيون أخبار الرضا', category: 'hadith' },
  12: { slug: 'uyun-akhbar-al-rida', volume: 2, titleAr: 'عيون أخبار الرضا', category: 'hadith' },
  13: { slug: 'al-amali-mufid', volume: 1, titleAr: 'الأمالي', category: 'hadith' },
  14: { slug: 'al-tawhid', volume: 1, titleAr: 'التوحيد', category: 'hadith' },
  17: { slug: 'kitab-al-duafa', volume: 1, titleAr: 'كتاب الضعفاء', category: 'rijal' },
  22: { slug: 'al-ghayba-numani', volume: 1, titleAr: 'كتاب الغيبة', category: 'hadith' },
  23: {
    slug: 'thawab-al-amal',
    volume: 1,
    titleAr: 'ثواب الأعمال وعقاب الأعمال',
    category: 'hadith',
  },
  24: { slug: 'kamil-al-ziyarat', volume: 1, titleAr: 'كامل الزيارات', category: 'hadith' },
  25: { slug: 'fadail-al-shia', volume: 1, titleAr: 'فضائل الشيعة', category: 'hadith' },
  26: { slug: 'sifat-al-shia', volume: 1, titleAr: 'صفات الشيعة', category: 'hadith' },
  27: { slug: 'al-ghayba-tusi', volume: 1, titleAr: 'كتاب الغيبة', category: 'hadith' },
  28: { slug: 'maani-al-akhbar', volume: 1, titleAr: 'معاني الأخبار', category: 'hadith' },
  29: { slug: 'al-amali-saduq', volume: 1, titleAr: 'الأمالي', category: 'hadith' },
  30: { slug: 'kitab-al-mumin', volume: 1, titleAr: 'كتاب المؤمن', category: 'hadith' },
  31: { slug: 'kitab-al-zuhd', volume: 1, titleAr: 'كتاب الزهد', category: 'akhlaq' },
  32: { slug: 'nahj-al-balagha', volume: 1, titleAr: 'نهج البلاغة', category: 'hadith' },
  33: { slug: 'risalat-al-huquq', volume: 1, titleAr: 'رسالة الحقوق', category: 'akhlaq' },
};
