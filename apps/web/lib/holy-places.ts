/*
 * Holy places for the Pilgrimage screens. Coordinates (and Arabic names) are from Wikidata
 * (CC0), each place keeping its item id so it can be checked: https://www.wikidata.org/wiki/<id>.
 * `ziyarat` lists the slugs of imported ziyarat texts read at that place.
 */
export type PlaceGroup = 'iraq' | 'iran' | 'syria' | 'hejaz';
export type HajjSite =
  'haram' | 'mina' | 'jamarat' | 'khayf' | 'muzdalifah' | 'mashar' | 'arafat' | 'namirah';

export interface HolyPlace {
  id: string;
  wikidata: string;
  lat: number;
  lng: number;
  name: { en: string; ur: string; ar: string };
  city: { en: string; ur: string; ar: string };
  group?: PlaceGroup;
  ziyarat?: string[];
}

const NAJAF = { en: 'Najaf', ur: 'نجف', ar: 'النجف' };
const KARBALA = { en: 'Karbala', ur: 'کربلا', ar: 'كربلاء' };
const KUFA = { en: 'Kufa', ur: 'کوفہ', ar: 'الكوفة' };
const KADHIMIYA = { en: 'Kadhimiya, Baghdad', ur: 'کاظمین، بغداد', ar: 'الكاظمية، بغداد' };
const SAMARRA = { en: 'Samarra', ur: 'سامرا', ar: 'سامراء' };
const MASHHAD = { en: 'Mashhad', ur: 'مشہد', ar: 'مشهد' };
const QOM = { en: 'Qom', ur: 'قم', ar: 'قم' };
const REY = { en: 'Rey, Tehran', ur: 'رے، تہران', ar: 'الري، طهران' };
const DAMASCUS = { en: 'Damascus', ur: 'دمشق', ar: 'دمشق' };
const MAKKAH = { en: 'Makkah', ur: 'مکہ', ar: 'مكة المكرمة' };
const MADINAH = { en: 'Madinah', ur: 'مدینہ', ar: 'المدينة المنورة' };

export const SHRINES: readonly HolyPlace[] = [
  {
    id: 'imam-ali',
    wikidata: 'Q838359',
    lat: 31.996111111,
    lng: 44.314166666,
    name: { en: 'Shrine of Imam ʿAli', ur: 'روضۂ امام علیؑ', ar: 'العتبة العلوية المقدسة' },
    city: NAJAF,
    group: 'iraq',
    ziyarat: [
      'ziyarat-of-imam-ali-on-the-day-of-ghadir',
      'ziyarat-of-imam-ali-on-the-day-of-the-mabath',
    ],
  },
  {
    id: 'kufa',
    wikidata: 'Q3906396',
    lat: 32.02861111,
    lng: 44.40083333,
    name: { en: 'Great Mosque of Kufa', ur: 'مسجد کوفہ', ar: 'مسجد الكوفة' },
    city: KUFA,
    group: 'iraq',
  },
  {
    id: 'imam-husayn',
    wikidata: 'Q773704',
    lat: 32.616388888,
    lng: 44.0325,
    name: { en: 'Shrine of Imam Husayn', ur: 'روضۂ امام حسینؑ', ar: 'العتبة الحسينية المقدسة' },
    city: KARBALA,
    group: 'iraq',
    ziyarat: [
      'ziyarat-al-mufjia-of-imam-husayn',
      'ziyarat-of-imam-husayn-on-the-two-eids',
      'ziyarat-of-imam-husayn-on-1-rajab-and-15-shaban',
      'ziyarat-of-imam-husayn-on-the-nights-of-qadr',
    ],
  },
  {
    id: 'abbas',
    wikidata: 'Q3250647',
    lat: 32.61718889,
    lng: 44.03621667,
    name: { en: 'Shrine of al-ʿAbbas', ur: 'روضۂ حضرت عباسؑ', ar: 'العتبة العباسية المقدسة' },
    city: KARBALA,
    group: 'iraq',
  },
  {
    id: 'kadhimiya',
    wikidata: 'Q154116',
    lat: 33.37997,
    lng: 44.33796,
    name: {
      en: 'Shrine of Imams al-Kazim and al-Jawad',
      ur: 'روضۂ امام کاظمؑ و امام جوادؑ',
      ar: 'العتبة الكاظمية المقدسة',
    },
    city: KADHIMIYA,
    group: 'iraq',
    ziyarat: ['ziyarat-of-imam-al-jawad'],
  },
  {
    id: 'askari',
    wikidata: 'Q309484',
    lat: 34.198889,
    lng: 43.873611,
    name: {
      en: 'Shrine of Imams al-Hadi and al-ʿAskari',
      ur: 'روضۂ امام ہادیؑ و امام عسکریؑ',
      ar: 'العتبة العسكرية المقدسة',
    },
    city: SAMARRA,
    group: 'iraq',
    ziyarat: ['ziyarat-of-hakima-khatun', 'ziyarat-of-narjis-khatun'],
  },
  {
    id: 'imam-rida',
    wikidata: 'Q1791841',
    lat: 36.287972222,
    lng: 59.615694444,
    name: { en: 'Shrine of Imam al-Rida', ur: 'روضۂ امام رضاؑ', ar: 'العتبة الرضوية المقدسة' },
    city: MASHHAD,
    group: 'iran',
    ziyarat: ['ziyarat-of-imam-al-rida'],
  },
  {
    id: 'masuma',
    wikidata: 'Q212110',
    lat: 34.6417,
    lng: 50.879,
    name: {
      en: 'Shrine of Fatima al-Maʿsuma',
      ur: 'روضۂ حضرت معصومہؑ',
      ar: 'العتبة الفاطمية المقدسة',
    },
    city: QOM,
    group: 'iran',
  },
  {
    id: 'shah-abd-al-azim',
    wikidata: 'Q3481204',
    lat: 35.585555555,
    lng: 51.435277777,
    name: {
      en: 'Shrine of Shah ʿAbd al-ʿAzim',
      ur: 'روضۂ شاہ عبدالعظیم',
      ar: 'مرقد الشاه عبد العظيم الحسني',
    },
    city: REY,
    group: 'iran',
    ziyarat: ['ziyarat-of-shah-abd-al-azim'],
  },
  {
    id: 'zaynab',
    wikidata: 'Q5294275',
    lat: 33.444444444,
    lng: 36.340833333,
    name: { en: 'Shrine of Sayyida Zaynab', ur: 'روضۂ بی بی زینبؑ', ar: 'مقام السيدة زينب' },
    city: DAMASCUS,
    group: 'syria',
  },
  {
    id: 'ruqayya',
    wikidata: 'Q3399936',
    lat: 33.51333333,
    lng: 36.30722222,
    name: { en: 'Shrine of Sayyida Ruqayya', ur: 'روضۂ بی بی رقیہؑ', ar: 'مقام رقية بنت الحسين' },
    city: DAMASCUS,
    group: 'syria',
  },
  {
    id: 'masjid-al-haram',
    wikidata: 'Q428858',
    lat: 21.4225,
    lng: 39.826111111,
    name: { en: 'al-Masjid al-Haram', ur: 'مسجد الحرام', ar: 'المسجد الحرام' },
    city: MAKKAH,
    group: 'hejaz',
  },
  {
    id: 'mualla',
    wikidata: 'Q42004',
    lat: 21.436991,
    lng: 39.829213,
    name: { en: 'Jannat al-Muʿalla', ur: 'جنت المعلیٰ', ar: 'مقبرة المعلاة' },
    city: MAKKAH,
    group: 'hejaz',
  },
  {
    id: 'masjid-al-nabawi',
    wikidata: 'Q486080',
    lat: 24.468333333,
    lng: 39.610833333,
    name: { en: 'al-Masjid al-Nabawi', ur: 'مسجد نبوی', ar: 'المسجد النبوي' },
    city: MADINAH,
    group: 'hejaz',
    ziyarat: ['ziyarat-al-jamia-al-saghira'],
  },
  {
    id: 'baqi',
    wikidata: 'Q154204',
    lat: 24.466944444,
    lng: 39.616388888,
    name: { en: 'Jannat al-Baqiʿ', ur: 'جنت البقیع', ar: 'البقيع' },
    city: MADINAH,
    group: 'hejaz',
  },
  {
    id: 'quba',
    wikidata: 'Q276569',
    lat: 24.439166666,
    lng: 39.617222222,
    name: { en: 'Quba Mosque', ur: 'مسجد قبا', ar: 'مسجد قباء' },
    city: MADINAH,
    group: 'hejaz',
  },
];

/** The places of the Hajj, between Makkah and ʿArafat. */
export const HAJJ_SITES: Readonly<Record<HajjSite, HolyPlace>> = {
  haram: SHRINES.find((p) => p.id === 'masjid-al-haram')!,
  mina: {
    id: 'mina',
    wikidata: 'Q753276',
    lat: 21.413333333,
    lng: 39.893333333,
    name: { en: 'Mina', ur: 'منیٰ', ar: 'منى' },
    city: MAKKAH,
  },
  jamarat: {
    id: 'jamarat',
    wikidata: 'Q1261987',
    lat: 21.4214,
    lng: 39.8728,
    name: { en: 'The Jamarat', ur: 'جمرات', ar: 'الجمرات' },
    city: MAKKAH,
  },
  khayf: {
    id: 'khayf',
    wikidata: 'Q12242727',
    lat: 21.4152705,
    lng: 39.8777986,
    name: { en: 'Masjid al-Khayf', ur: 'مسجد خیف', ar: 'مسجد الخيف' },
    city: MAKKAH,
  },
  muzdalifah: {
    id: 'muzdalifah',
    wikidata: 'Q1788735',
    lat: 21.3925,
    lng: 39.937777777,
    name: { en: 'Muzdalifah', ur: 'مزدلفہ', ar: 'مزدلفة' },
    city: MAKKAH,
  },
  mashar: {
    id: 'mashar',
    wikidata: 'Q12242779',
    lat: 21.386211,
    lng: 39.912486,
    name: { en: 'Masjid al-Mashʿar al-Haram', ur: 'مسجد مشعر الحرام', ar: 'مسجد المشعر الحرام' },
    city: MAKKAH,
  },
  arafat: {
    id: 'arafat',
    wikidata: 'Q216894',
    lat: 21.354831,
    lng: 39.983886,
    name: { en: 'ʿArafat', ur: 'عرفات', ar: 'عرفات' },
    city: MAKKAH,
  },
  namirah: {
    id: 'namirah',
    wikidata: 'Q12242853',
    lat: 21.352777777,
    lng: 39.966111111,
    name: { en: 'Masjid Namirah', ur: 'مسجد نمرہ', ar: 'مسجد نمرة' },
    city: MAKKAH,
  },
};

/** Meqats where pilgrims put on ihram (Hajj Rituals, "Meqats for wearing ihram"). */
export const MEQATS: readonly (HolyPlace & { for: { en: string; ur: string; ar: string } })[] = [
  {
    id: 'dhul-hulayfah',
    wikidata: 'Q6783320',
    lat: 24.41361111,
    lng: 39.54277778,
    name: {
      en: 'Dhul-Hulayfah (Masjid al-Shajarah)',
      ur: 'ذوالحلیفہ (مسجد شجرہ)',
      ar: 'ذو الحليفة (مسجد الشجرة)',
    },
    city: MADINAH,
    for: { en: 'Coming from Madinah', ur: 'مدینہ سے آنے والوں کے لیے', ar: 'للقادمين من المدينة' },
  },
  {
    id: 'juhfah',
    wikidata: 'Q12185431',
    lat: 22.74057,
    lng: 39.136669,
    name: { en: 'al-Juhfah', ur: 'جحفہ', ar: 'الجحفة' },
    city: { en: 'near Rabigh', ur: 'رابغ کے قریب', ar: 'قرب رابغ' },
    for: {
      en: 'Syria, Egypt and the West',
      ur: 'شام، مصر اور مغرب کی طرف سے',
      ar: 'لأهل الشام ومصر والمغرب',
    },
  },
  {
    id: 'yalamlam',
    wikidata: 'Q3595659',
    lat: 20.5179,
    lng: 39.8702,
    name: { en: 'Yalamlam', ur: 'یلملم', ar: 'يلملم' },
    city: { en: 'south of Makkah', ur: 'مکہ کے جنوب میں', ar: 'جنوب مكة' },
    for: { en: 'Yemen and those passing there', ur: 'یمن کی طرف سے', ar: 'لأهل اليمن' },
  },
  {
    id: 'dhat-irq',
    wikidata: 'Q12212593',
    lat: 21.929964,
    lng: 40.425497,
    name: {
      en: 'Dhat ʿIrq (Wadi al-ʿAqiq)',
      ur: 'ذات عرق (وادی عقیق)',
      ar: 'ذات عرق (وادي العقيق)',
    },
    city: { en: 'north-east of Makkah', ur: 'مکہ کے شمال مشرق میں', ar: 'شمال شرق مكة' },
    for: { en: 'Iraq and Najd', ur: 'عراق اور نجد کی طرف سے', ar: 'لأهل العراق ونجد' },
  },
];

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in kilometres. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** A link that opens the place in the reader's maps (OpenStreetMap on the web). */
export function mapsHref(p: { lat: number; lng: number }): string {
  return `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(5)}&mlon=${p.lng.toFixed(5)}#map=16/${p.lat.toFixed(5)}/${p.lng.toFixed(5)}`;
}

/** Points placed in a box, keeping north up and east to the right (equirectangular, scaled by latitude). */
export function project(
  points: readonly { lat: number; lng: number }[],
  width: number,
  height: number,
  pad = 24,
) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const k = Math.cos(rad(midLat));
  const minX = Math.min(...lngs) * k;
  const maxX = Math.max(...lngs) * k;
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const s = Math.min(
    (width - 2 * pad) / Math.max(maxX - minX, 1e-6),
    (height - 2 * pad) / Math.max(maxY - minY, 1e-6),
  );
  const ox = (width - (maxX - minX) * s) / 2;
  const oy = (height - (maxY - minY) * s) / 2;
  return {
    at: (p: { lat: number; lng: number }) => ({
      x: ox + (p.lng * k - minX) * s,
      y: oy + (maxY - p.lat) * s,
    }),
    /** Pixels per kilometre, for a scale bar. */
    pxPerKm: s / 111.32,
  };
}
