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
  const today = prayerTimes(now, lat, lng, method);
  for (const p of ADHAN_PRAYERS) if (today[p] > now) return { prayer: p, at: today[p] };
  const tomorrow = prayerTimes(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
    lat,
    lng,
    method,
  );
  return { prayer: 'fajr', at: tomorrow.fajr };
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
