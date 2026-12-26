import {
  Body,
  Equator,
  Horizon,
  MakeTime,
  NextLocalSolarEclipse,
  NextLunarEclipse,
  Observer,
  SearchLocalSolarEclipse,
  SearchLunarEclipse,
} from 'astronomy-engine';

/*
 * Eclipses seen from the reader's place, worked out on the device (astronomy-engine, MIT): the
 * phenomena for which Salat al-Ayat becomes obligatory (Sistani, Islamic Laws, ruling 1470), and
 * only for people of the area where it happens (ruling 1473). Penumbral lunar eclipses are not
 * listed: the Moon does not visibly darken.
 */
export interface LocalEclipse {
  kind: 'solar' | 'lunar';
  /** partial, annular or total. */
  type: string;
  begin: Date;
  peak: Date;
  end: Date;
  /** Fraction of the Sun's or Moon's disc covered at the peak, 0..1. */
  covered: number;
}

const MIN = 60_000;

function moonUp(at: Date, obs: Observer): boolean {
  const time = MakeTime(at);
  const eq = Equator(Body.Moon, time, obs, true, true);
  return Horizon(time, obs, eq.ra, eq.dec, 'normal').altitude > 0;
}

/** The next eclipses seen from a place, soonest first. */
export function upcomingEclipses(
  lat: number,
  lng: number,
  from = new Date(),
  count = 4,
): LocalEclipse[] {
  const obs = new Observer(lat, lng, 0);
  const out: LocalEclipse[] = [];

  let s = SearchLocalSolarEclipse(from, obs);
  for (let i = 0; i < count; i++) {
    const begin = s.partial_begin;
    const end = s.partial_end;
    // Seen only if the Sun is up during some of it.
    if (begin.altitude > 0 || s.peak.altitude > 0 || end.altitude > 0)
      out.push({
        kind: 'solar',
        type: s.kind,
        begin: begin.time.date,
        peak: s.peak.time.date,
        end: end.time.date,
        covered: s.obscuration,
      });
    s = NextLocalSolarEclipse(s.peak.time, obs);
  }

  let l = SearchLunarEclipse(from);
  for (let found = 0, tries = 0; found < count && tries < 24; tries++) {
    if (l.kind !== 'penumbral' && l.sd_partial > 0) {
      const peak = l.peak.date;
      const begin = new Date(peak.getTime() - l.sd_partial * MIN);
      const end = new Date(peak.getTime() + l.sd_partial * MIN);
      const seen = [0, 0.25, 0.5, 0.75, 1].some((f) =>
        moonUp(new Date(begin.getTime() + f * (end.getTime() - begin.getTime())), obs),
      );
      if (seen) {
        out.push({ kind: 'lunar', type: l.kind, begin, peak, end, covered: l.obscuration });
        found++;
      }
    }
    l = NextLunarEclipse(l.peak);
  }

  return out
    .filter((e) => e.end.getTime() > from.getTime())
    .sort((a, b) => a.begin.getTime() - b.begin.getTime())
    .slice(0, count);
}
