import { describe, expect, it } from 'vitest';
import { bearingTo, nextPrayer, prayerTimes, prayerWindow, qibla } from './prayer';

/*
 * Expected times come from an independent implementation of the PrayTimes.org algorithm (sun
 * position by the USNO approximation) with the Leva Institute angles (Fajr 16°, Maghrib 4°,
 * Isha 14°), for Qum at UTC+3:30, written separately from the code under test.
 */
const QUM = { lat: 34.6401, lng: 50.8764 };
const hm = (d: Date) => new Date(d.getTime() + 3.5 * 3600e3).toISOString().slice(11, 16);

describe("Ja'fari prayer times (Leva, Qum)", () => {
  it.each([
    [
      [2026, 6, 21],
      {
        fajr: '03:22',
        sunrise: '04:54',
        dhuhr: '12:08',
        asr: '15:55',
        sunset: '19:23',
        maghrib: '19:41',
        isha: '20:42',
      },
    ],
    [
      [2026, 12, 21],
      {
        fajr: '05:49',
        sunrise: '07:09',
        dhuhr: '12:04',
        asr: '14:42',
        sunset: '16:59',
        maghrib: '17:17',
        isha: '18:09',
      },
    ],
  ] as const)('%j matches the independent calculation', ([y, m, d], want) => {
    const t = prayerTimes(new Date(y, m - 1, d), QUM.lat, QUM.lng, 'leva');
    for (const [k, v] of Object.entries(want)) expect(hm(t[k as keyof typeof t]), k).toBe(v);
  });

  it('puts Maghrib after sunset and midnight half way from sunset to the next Fajr', () => {
    const day = new Date(2026, 2, 1);
    const t = prayerTimes(day, QUM.lat, QUM.lng, 'leva');
    const next = prayerTimes(new Date(2026, 2, 2), QUM.lat, QUM.lng, 'leva');
    expect(t.maghrib > t.sunset).toBe(true);
    expect(t.midnight.getTime()).toBe(
      t.sunset.getTime() + (next.fajr.getTime() - t.sunset.getTime()) / 2,
    );
  });

  it('Tehran method uses a later Fajr than Leva (17.7° against 16°)', () => {
    const day = new Date(2026, 2, 1);
    const leva = prayerTimes(day, QUM.lat, QUM.lng, 'leva');
    const tehran = prayerTimes(day, QUM.lat, QUM.lng, 'tehran');
    expect(tehran.fajr < leva.fajr).toBe(true);
  });

  it("gives tomorrow's Fajr after Maghrib", () => {
    const t = prayerTimes(new Date(2026, 2, 1), QUM.lat, QUM.lng, 'leva');
    const n = nextPrayer(new Date(t.maghrib.getTime() + 60_000), QUM.lat, QUM.lng, 'leva');
    expect(n.prayer).toBe('fajr');
    expect(n.at > t.maghrib).toBe(true);
  });
});

describe('Qibla and shrine bearings', () => {
  // Expected bearings from a separate great-circle calculation (London's 119° is the widely
  // published figure).
  it('matches independent bearings for Qum, Karachi and London', () => {
    expect(qibla(QUM.lat, QUM.lng)).toBeCloseTo(219.19, 1);
    expect(qibla(24.8607, 67.0011)).toBeCloseTo(267.74, 1);
    expect(qibla(51.5074, -0.1278)).toBeCloseTo(118.99, 1);
  });
  it('agrees with the great-circle formula used for the shrines', () => {
    const b = bearingTo(51.5074, -0.1278, 21.422487, 39.826206);
    expect(b.bearing).toBeCloseTo(qibla(51.5074, -0.1278), 1);
    expect(Math.round(b.km / 10) * 10).toBe(4790);
  });
});

describe('next of a chosen set, day part and arc', () => {
  const QUM = { lat: 34.6416, lng: 50.8788 };
  it('finds the next chosen prayer, rolling over to tomorrow', async () => {
    const { nextOf, prayerTimes } = await import('./prayer');
    const day = new Date(2026, 5, 21, 12, 0);
    const t = prayerTimes(day, QUM.lat, QUM.lng, 'leva');
    const late = new Date(t.isha.getTime() + 60_000);
    const n = nextOf(['isha', 'fajr'], late, QUM.lat, QUM.lng, 'leva')!;
    expect(n.prayer).toBe('fajr');
    const tomorrow = prayerTimes(new Date(2026, 5, 22, 12, 0), QUM.lat, QUM.lng, 'leva');
    expect(n.at.getTime()).toBe(tomorrow.fajr.getTime());
    expect(nextOf([], day, QUM.lat, QUM.lng, 'leva')).toBeNull();
  });
  it('tints by part of day and tracks the sun across the arc', async () => {
    const { dayPart, arcProgress, prayerTimes } = await import('./prayer');
    const day = new Date(2026, 5, 21, 12, 0);
    const t = prayerTimes(day, QUM.lat, QUM.lng, 'leva');
    expect(dayPart(new Date(t.fajr.getTime() + 60_000), t)).toBe('dawn');
    expect(dayPart(new Date(t.dhuhr.getTime() + 60_000), t)).toBe('day');
    expect(dayPart(new Date(t.isha.getTime() + 60_000), t)).toBe('night');
    const noon = arcProgress(t.dhuhr, QUM.lat, QUM.lng, 'leva');
    expect(noon.night).toBe(false);
    expect(noon.f).toBeGreaterThan(0.45);
    expect(noon.f).toBeLessThan(0.55);
  });
});

describe('the running prayer window (Sistani, rulings 717, 723, 726, 728)', () => {
  const today = prayerTimes(new Date(2026, 11, 26), QUM.lat, QUM.lng, 'leva');
  const yesterday = prayerTimes(new Date(2026, 11, 25), QUM.lat, QUM.lng, 'leva');
  const at = (d: Date, mins: number) => new Date(d.getTime() + mins * 60_000);

  it('runs Fajr to sunrise, Dhuhr and Asr to sunset, Maghrib and Isha to midnight', () => {
    expect(prayerWindow(at(today.fajr, 5), today, yesterday)).toMatchObject({
      prayer: 'fajr',
      end: today.sunrise,
      endsAt: 'sunrise',
    });
    expect(prayerWindow(at(today.dhuhr, 5), today, yesterday)).toMatchObject({
      prayer: 'dhuhr',
      end: today.sunset,
    });
    expect(prayerWindow(at(today.asr, 5), today, yesterday)).toMatchObject({
      prayer: 'asr',
      end: today.sunset,
    });
    expect(prayerWindow(at(today.maghrib, 5), today, yesterday)).toMatchObject({
      prayer: 'maghrib',
      end: today.midnight,
    });
    expect(prayerWindow(at(today.isha, 5), today, yesterday)).toMatchObject({
      prayer: 'isha',
      end: today.midnight,
      endsAt: 'midnight',
    });
  });

  it('has nothing due between sunrise and Dhuhr, or between midnight and Fajr', () => {
    expect(prayerWindow(at(today.sunrise, 30), today, yesterday)).toBeNull();
    expect(prayerWindow(at(today.fajr, -30), today, yesterday)).toBeNull();
  });
});
