/**
 * Editorial metadata for Ciyoku/BooksCollection, keyed by the repository's folder name.
 * Gives each Arabic-only book a stable Latin slug, an English title and our category.
 * Slugs ending in "-text" mark a second edition of a book that Thaqalayn also provides.
 * Folders not listed are imported as drafts with a generated slug, for an admin to classify.
 */
export type Category =
  | 'hadith'
  | 'quran_tafsir'
  | 'duas'
  | 'history'
  | 'fiqh'
  | 'akhlaq'
  | 'aqaid'
  | 'rijal'
  | 'usul'
  | 'language';

export interface BcMeta {
  slug: string;
  titleEn: string;
  category: Category;
}

export const BOOKSCOLLECTION_BOOKS: Record<string, BcMeta> = {
  'أمل الآمل': { slug: 'amal-al-amil', titleEn: 'Amal al-Amil', category: 'rijal' },
  'أوزان المقادير': { slug: 'awzan-al-maqadir', titleEn: 'Awzan al-Maqadir', category: 'fiqh' },
  'الأصول الأصيلة': { slug: 'al-usul-al-asila', titleEn: 'Al-Usul al-Asila', category: 'usul' },
  'الأمالي-الصدوق': {
    slug: 'al-amali-saduq-text',
    titleEn: 'Al-Amali (al-Saduq)',
    category: 'hadith',
  },
  'الأمالي-الطوسي': { slug: 'al-amali-tusi', titleEn: 'Al-Amali (al-Tusi)', category: 'hadith' },
  'الأمالي-المفيد': {
    slug: 'al-amali-mufid-text',
    titleEn: 'Al-Amali (al-Mufid)',
    category: 'hadith',
  },
  الأهليلجة: { slug: 'al-ihlilaja', titleEn: 'Al-Ihlilaja', category: 'aqaid' },
  الإحتجاج: { slug: 'al-ihtijaj', titleEn: 'Al-Ihtijaj', category: 'hadith' },
  الإعتقادات: { slug: 'al-itiqadat', titleEn: 'Al-Itiqadat', category: 'aqaid' },
  الاختصاص: { slug: 'al-ikhtisas', titleEn: 'Al-Ikhtisas', category: 'hadith' },
  الاستبصار: { slug: 'al-istibsar', titleEn: 'Al-Istibsar', category: 'hadith' },
  التمحيص: { slug: 'al-tamhis', titleEn: 'Al-Tamhis', category: 'hadith' },
  'التنبيه بالمعلوم': {
    slug: 'al-tanbih-bil-malum',
    titleEn: 'Al-Tanbih bil-Malum',
    category: 'aqaid',
  },
  التوحيد: { slug: 'al-tawhid-text', titleEn: 'Al-Tawhid', category: 'hadith' },
  'الجواهر السنية في الأحادية القدسية': {
    slug: 'al-jawahir-al-saniyya',
    titleEn: 'Al-Jawahir al-Saniyya fi al-Ahadith al-Qudsiyya',
    category: 'hadith',
  },
  'الحاشية على أصول الكافي': {
    slug: 'al-hashiya-ala-usul-al-kafi',
    titleEn: 'Al-Hashiya ala Usul al-Kafi',
    category: 'hadith',
  },
  الخصال: { slug: 'al-khisal-text', titleEn: 'Al-Khisal', category: 'hadith' },
  'الدرر النجفية من الملتقطات اليوسفية': {
    slug: 'al-durar-al-najafiyya',
    titleEn: 'Al-Durar al-Najafiyya',
    category: 'fiqh',
  },
  'الشهاب الثاقب في وجوب صلاة الجمعة العيني': {
    slug: 'al-shihab-al-thaqib',
    titleEn: 'Al-Shihab al-Thaqib',
    category: 'fiqh',
  },
  الغيبة: { slug: 'al-ghayba-tusi-text', titleEn: 'Kitab al-Ghayba (al-Tusi)', category: 'hadith' },
  'الغيبة للنعماني': {
    slug: 'al-ghayba-numani-text',
    titleEn: 'Kitab al-Ghayba (al-Numani)',
    category: 'hadith',
  },
  'الفصول المهمة في أصول الأئمة': {
    slug: 'al-fusul-al-muhimma',
    titleEn: 'Al-Fusul al-Muhimma fi Usul al-Aimma',
    category: 'hadith',
  },
  'الفوائد الطوسية': {
    slug: 'al-fawaid-al-tusiyya',
    titleEn: 'Al-Fawaid al-Tusiyya',
    category: 'usul',
  },
  'الفوائد المدنية و بذيله الشواهد المكية': {
    slug: 'al-fawaid-al-madaniyya',
    titleEn: 'Al-Fawaid al-Madaniyya',
    category: 'usul',
  },
  القطارة: { slug: 'al-qutara', titleEn: 'Al-Qutara', category: 'language' },
  الكافي: { slug: 'al-kafi-text', titleEn: 'Al-Kafi', category: 'hadith' },
  'المسائل السروية': {
    slug: 'al-masail-al-sarawiyya',
    titleEn: 'Al-Masail al-Sarawiyya',
    category: 'aqaid',
  },
  'المقدمة الآجرومية': {
    slug: 'al-ajurrumiyya',
    titleEn: 'Al-Muqaddima al-Ajurrumiyya',
    category: 'language',
  },
  'النخبة في الحكمة العملية و الأحكام الشرعية': {
    slug: 'al-nukhba',
    titleEn: 'Al-Nukhba',
    category: 'fiqh',
  },
  النوادر: { slug: 'al-nawadir', titleEn: 'Al-Nawadir', category: 'hadith' },
  'بداية الهداية': { slug: 'bidayat-al-hidaya', titleEn: 'Bidayat al-Hidaya', category: 'fiqh' },
  'تحف العقول': { slug: 'tuhaf-al-uqul', titleEn: 'Tuhaf al-Uqul', category: 'hadith' },
  'تفسير القمي': { slug: 'tafsir-al-qummi', titleEn: 'Tafsir al-Qummi', category: 'quran_tafsir' },
  'تهذيب الأحكام': {
    slug: 'tahdhib-al-ahkam-text',
    titleEn: 'Tahdhib al-Ahkam',
    category: 'hadith',
  },
  'توحيد المفضل': { slug: 'tawhid-al-mufaddal', titleEn: 'Tawhid al-Mufaddal', category: 'aqaid' },
  'دلائل الإمامة': { slug: 'dalail-al-imama', titleEn: 'Dalail al-Imama', category: 'history' },
  'رسالة الاثني عشرية في الرد على الصوفية': {
    slug: 'al-ithna-ashariyya',
    titleEn: 'Al-Risala al-Ithna Ashariyya',
    category: 'aqaid',
  },
  'رسالة في الغناء': {
    slug: 'risala-fi-al-ghina',
    titleEn: 'Risala fi al-Ghina',
    category: 'fiqh',
  },
  'زاد المعاد': { slug: 'zad-al-maad', titleEn: 'Zad al-Maad', category: 'duas' },
  'سفينة النجاة': { slug: 'safinat-al-najat', titleEn: 'Safinat al-Najat', category: 'aqaid' },
  'شرح الرسالة الصلاتية': {
    slug: 'sharh-al-risala-al-salatiyya',
    titleEn: 'Sharh al-Risala al-Salatiyya',
    category: 'fiqh',
  },
  'عقائد الإسلام': { slug: 'aqaid-al-islam', titleEn: 'Aqaid al-Islam', category: 'aqaid' },
  'علل-الشرائع': { slug: 'ilal-al-sharai', titleEn: 'Ilal al-Sharai', category: 'hadith' },
  'فقه الرضا': { slug: 'fiqh-al-rida', titleEn: 'Fiqh al-Rida', category: 'fiqh' },
  'قرب-الإسناد': { slug: 'qurb-al-isnad', titleEn: 'Qurb al-Isnad', category: 'hadith' },
  'كشف الأسرار في شرح الاستبصار': {
    slug: 'kashf-al-asrar',
    titleEn: 'Kashf al-Asrar fi Sharh al-Istibsar',
    category: 'hadith',
  },
  'كمال الدين و تمام النعمة': {
    slug: 'kamal-al-din-text',
    titleEn: 'Kamal al-Din wa Tamam al-Nima',
    category: 'hadith',
  },
  'مجمع البحرين': { slug: 'majma-al-bahrayn', titleEn: 'Majma al-Bahrayn', category: 'language' },
  'معاني-الأخبار': { slug: 'maani-al-akhbar-text', titleEn: 'Maani al-Akhbar', category: 'hadith' },
  'من لا يحضره الفقيه': {
    slug: 'man-la-yahduruhu-al-faqih-text',
    titleEn: 'Man La Yahduruhu al-Faqih',
    category: 'hadith',
  },
  'منهاج النجاة': { slug: 'minhaj-al-najat', titleEn: 'Minhaj al-Najat', category: 'fiqh' },
  'نقد الأصول الفقهية': {
    slug: 'naqd-al-usul-al-fiqhiyya',
    titleEn: 'Naqd al-Usul al-Fiqhiyya',
    category: 'usul',
  },
  'نوادر الأخبار فيما يتعلق بأصول الدين': {
    slug: 'nawadir-al-akhbar',
    titleEn: 'Nawadir al-Akhbar',
    category: 'aqaid',
  },
  'هداية الأمة إلى أحكام الأئمة': {
    slug: 'hidayat-al-umma',
    titleEn: 'Hidayat al-Umma ila Ahkam al-Aimma',
    category: 'fiqh',
  },
};
