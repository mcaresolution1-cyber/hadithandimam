import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  Madhab,
  PrayerTimes,
  Qibla,
} from 'adhan';

/*
 * Prayer times and Qibla, calculated on the device (no network, no account). Ja'fari methods:
 *
 * - Leva Institute, Qum: Fajr 16°, Maghrib 4°, Isha 14° below the horizon.
 * - Institute of Geophysics, University of Tehran: Fajr 17.7°, Maghrib 4.5°, Isha 14°.
 *
 * Maghrib is when the eastern redness has gone (the Maghrib angle), not sunset; midnight is half
 * way from sunset to the next Fajr, as in Ja'fari fiqh.
 */
export type PrayerMethod = 'leva' | 'tehran';

export const PRAYER_METHODS: Record<PrayerMethod, { label: string }> = {
  leva: { label: 'Leva Institute, Qum' },
  tehran: { label: 'University of Tehran' },
};

function params(method: PrayerMethod): CalculationParameters {
  if (method === 'tehran') return CalculationMethod.Tehran();
  const p = new CalculationParameters('Other', 16, 14);
  p.maghribAngle = 4;
  return p;
}

export const PRAYERS = [
  'fajr',
  'sunrise',
  'dhuhr',
  'asr',
  'sunset',
  'maghrib',
  'isha',
  'midnight',
] as const;
export type Prayer = (typeof PRAYERS)[number];
/** The times that call for prayer (and an adhan alert); the rest are boundaries. */
export const ADHAN_PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'maghrib'];

export type DayTimes = Record<Prayer, Date>;

export function prayerTimes(
  date: Date,
  lat: number,
  lng: number,
  method: PrayerMethod = 'leva',
): DayTimes {
  const coords = new Coordinates(lat, lng);
  const p = params(method);
  p.madhab = Madhab.Shafi;
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const t = new PrayerTimes(coords, day, p);
  const next = new PrayerTimes(
    coords,
    new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1),
    p,
  );
  // adhan's `maghrib` is sunset plus the angle when maghribAngle is set; its `sunset` is in
  // sunnahTimes only, so take sunset from a run with no Maghrib angle.
  const p0 = params(method);
  p0.maghribAngle = 0;
  const sunset = new PrayerTimes(coords, day, p0).maghrib;
  const midnight = new Date(sunset.getTime() + (next.fajr.getTime() - sunset.getTime()) / 2);
  return {
    fajr: t.fajr,
    sunrise: t.sunrise,
    dhuhr: t.dhuhr,
    asr: t.asr,
    sunset,
    maghrib: t.maghrib,
    isha: t.isha,
    midnight,
  };
}

/** The next adhan time from `now` (today's, or tomorrow's Fajr). */
export function nextPrayer(
  now: Date,
  lat: number,
  lng: number,
  method: PrayerMethod,
): { prayer: Prayer; at: Date } {
  return nextOf(ADHAN_PRAYERS, now, lat, lng, method) ?? { prayer: 'fajr', at: now };
}

/** The next of `which` after `now`, today's or tomorrow's; null when `which` is empty. */
export function nextOf(
  which: readonly Prayer[],
  now: Date,
  lat: number,
  lng: number,
  method: PrayerMethod,
): { prayer: Prayer; at: Date } | null {
  if (!which.length) return null;
  const order = PRAYERS.filter((p) => which.includes(p));
  const today = prayerTimes(now, lat, lng, method);
  for (const p of order) if (today[p] > now) return { prayer: p, at: today[p] };
  const tomorrow = prayerTimes(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
    lat,
    lng,
    method,
  );
  return { prayer: order[0]!, at: tomorrow[order[0]!] };
}

/** The six times shown as rows on the prayer screen (sunset and midnight are a footer line). */
export const LISTED: readonly Prayer[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

/** Arabic names, shown under the English or Urdu one whatever the interface language. */
export const PRAYER_AR: Record<Prayer, string> = {
  fajr: 'الفجر',
  sunrise: 'الشروق',
  dhuhr: 'الظهر',
  asr: 'العصر',
  sunset: 'الغروب',
  maghrib: 'المغرب',
  isha: 'العشاء',
  midnight: 'منتصف الليل',
};

/** Part of the day, for the hero card's tint. */
export type DayPart = 'dawn' | 'day' | 'golden' | 'dusk' | 'night';
export function dayPart(now: Date, t: DayTimes): DayPart {
  if (now < t.fajr || now >= t.isha) return 'night';
  if (now < t.sunrise) return 'dawn';
  if (now < t.asr) return 'day';
  if (now < t.sunset) return 'golden';
  return 'dusk';
}

/**
 * Where the sun (by day) or the night (after sunset) has got to, 0 to 1, for the arc on the
 * prayer screen: sunrise to sunset by day, sunset to the next sunrise by night.
 */
export function arcProgress(
  now: Date,
  lat: number,
  lng: number,
  method: PrayerMethod,
): { night: boolean; f: number } {
  const t = prayerTimes(now, lat, lng, method);
  const span = (a: Date, b: Date) =>
    Math.min(1, Math.max(0, (now.getTime() - a.getTime()) / (b.getTime() - a.getTime())));
  if (now >= t.sunrise && now < t.sunset) return { night: false, f: span(t.sunrise, t.sunset) };
  if (now >= t.sunset) {
    const next = prayerTimes(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
      lat,
      lng,
      method,
    );
    return { night: true, f: span(t.sunset, next.sunrise) };
  }
  const prev = prayerTimes(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1),
    lat,
    lng,
    method,
  );
  return { night: true, f: span(prev.sunset, t.sunrise) };
}

/** Holy places the Qibla page points to, besides the Kaaba. */
export const SHRINES = [
  { id: 'kaaba', lat: 21.422487, lng: 39.826206 },
  { id: 'madina', lat: 24.467238, lng: 39.611133 },
  { id: 'najaf', lat: 31.995977, lng: 44.314513 },
  { id: 'karbala', lat: 32.616516, lng: 44.032488 },
  { id: 'kazimayn', lat: 33.379877, lng: 44.338031 },
  { id: 'samarra', lat: 34.198831, lng: 43.873762 },
  { id: 'mashhad', lat: 36.287973, lng: 59.615726 },
  { id: 'qum', lat: 34.641613, lng: 50.878827 },
] as const;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Initial great-circle bearing (degrees from true north) and distance (km). */
export function bearingTo(lat: number, lng: number, toLat: number, toLng: number) {
  const φ1 = rad(lat);
  const φ2 = rad(toLat);
  const Δλ = rad(toLng - lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const bearing = (deg(Math.atan2(y, x)) + 360) % 360;
  const a = Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return { bearing, km };
}

/** Qibla bearing, from adhan (same great-circle formula as above). */
export function qibla(lat: number, lng: number): number {
  return Qibla(new Coordinates(lat, lng));
}

/**
 * The obligatory prayer whose time is running, and when that time ends (Sistani, Islamic Laws):
 * Fajr until sunrise (ruling 728), Dhuhr and Asr until sunset (ruling 717), Maghrib and Isha
 * until midnight (rulings 723, 726). Null between sunrise and Dhuhr, when no prayer is due.
 */
export const WINDOW_RULING: Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', number> = {
  fajr: 728,
  dhuhr: 717,
  asr: 717,
  maghrib: 723,
  isha: 726,
};

export function prayerWindow(
  now: Date,
  today: DayTimes,
  yesterday: DayTimes,
): {
  prayer: 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
  start: Date;
  end: Date;
  endsAt: 'sunrise' | 'sunset' | 'midnight';
} | null {
  const t = now.getTime();
  // Just after 00:00 the night's midnight may not have come yet: yesterday's Isha still runs.
  if (t >= yesterday.isha.getTime() && t < yesterday.midnight.getTime())
    return { prayer: 'isha', start: yesterday.isha, end: yesterday.midnight, endsAt: 'midnight' };
  if (t >= today.fajr.getTime() && t < today.sunrise.getTime())
    return { prayer: 'fajr', start: today.fajr, end: today.sunrise, endsAt: 'sunrise' };
  if (t >= today.asr.getTime() && t < today.sunset.getTime())
    return { prayer: 'asr', start: today.asr, end: today.sunset, endsAt: 'sunset' };
  if (t >= today.dhuhr.getTime() && t < today.sunset.getTime())
    return { prayer: 'dhuhr', start: today.dhuhr, end: today.sunset, endsAt: 'sunset' };
  if (t >= today.isha.getTime() && t < today.midnight.getTime())
    return { prayer: 'isha', start: today.isha, end: today.midnight, endsAt: 'midnight' };
  if (t >= today.maghrib.getTime() && t < today.midnight.getTime())
    return { prayer: 'maghrib', start: today.maghrib, end: today.midnight, endsAt: 'midnight' };
  return null;
}
