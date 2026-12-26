import type { HajjSite } from './holy-places';

/*
 * The acts of Umrah and Hajj in order, as Sayyid al-Sistani's "Hajj Rituals" lists them
 * (sistani.org, book 47): Umrat al-Tamattuʿ in Rule 148, Hajj al-Tamattuʿ in Rule 149, and
 * Umrat al-Mufradah, which adds Tawaf al-Nisaʾ and its prayer, in Rule 139. Each step links to
 * the chapter with its full rules. Wording on screen is a short summary (i18n `hajj.step.*`).
 */
export const HAJJ_BOOK = 'https://www.sistani.org/english/book/47';
export type Rite = 'umrah-tamattu' | 'hajj-tamattu' | 'umrah-mufradah';
export const RITES: readonly Rite[] = ['umrah-tamattu', 'hajj-tamattu', 'umrah-mufradah'];

export type StepKey =
  | 'ihram-meqat'
  | 'tawaf'
  | 'tawaf-prayer'
  | 'say'
  | 'taqseer'
  | 'tawaf-nisa'
  | 'tawaf-nisa-prayer'
  | 'ihram-makkah'
  | 'arafat'
  | 'muzdalifah'
  | 'rami-aqabah'
  | 'sacrifice'
  | 'halq'
  | 'tawaf-ziyarah'
  | 'mina-nights'
  | 'rami-three';

export interface Step {
  key: StepKey;
  /** Chapter of Hajj Rituals with the rules for this act. */
  page: number;
  site?: HajjSite;
  /** Day of Dhul-Hijjah for the acts of Hajj, as Rule 149 gives it. */
  day?: '9' | 'eid-eve' | '10' | '11-12' | 'after';
  counter?: 'tawaf' | 'say';
}

const umrahCore: Step[] = [
  { key: 'ihram-meqat', page: 2092 },
  { key: 'tawaf', page: 2097, site: 'haram', counter: 'tawaf' },
  { key: 'tawaf-prayer', page: 2100, site: 'haram' },
  { key: 'say', page: 2101, site: 'haram', counter: 'say' },
  { key: 'taqseer', page: 2103, site: 'haram' },
];

export const STEPS: Record<Rite, { rule: number; steps: Step[] }> = {
  'umrah-tamattu': { rule: 148, steps: umrahCore },
  'umrah-mufradah': {
    rule: 139,
    steps: [
      ...umrahCore,
      { key: 'tawaf-nisa', page: 2110, site: 'haram', counter: 'tawaf' },
      { key: 'tawaf-nisa-prayer', page: 2110, site: 'haram' },
    ],
  },
  'hajj-tamattu': {
    rule: 149,
    steps: [
      { key: 'ihram-makkah', page: 2104, site: 'haram' },
      { key: 'arafat', page: 2105, site: 'arafat', day: '9' },
      { key: 'muzdalifah', page: 2106, site: 'muzdalifah', day: 'eid-eve' },
      { key: 'rami-aqabah', page: 2107, site: 'jamarat', day: '10' },
      { key: 'sacrifice', page: 2108, site: 'mina', day: '10' },
      { key: 'halq', page: 2109, site: 'mina', day: '10' },
      { key: 'tawaf-ziyarah', page: 2097, site: 'haram', day: 'after', counter: 'tawaf' },
      { key: 'tawaf-prayer', page: 2100, site: 'haram', day: 'after' },
      { key: 'say', page: 2101, site: 'haram', day: 'after', counter: 'say' },
      { key: 'tawaf-nisa', page: 2110, site: 'haram', day: 'after', counter: 'tawaf' },
      { key: 'tawaf-nisa-prayer', page: 2110, site: 'haram', day: 'after' },
      { key: 'mina-nights', page: 2111, site: 'mina', day: '11-12' },
      { key: 'rami-three', page: 2112, site: 'jamarat', day: '11-12' },
    ],
  },
};

export const chapterHref = (page: number) => `${HAJJ_BOOK}/${page}/`;

/** Rounds of tawaf (7, from the Black Stone) and laps of saʿy (7, Safa to Marwah and back). */
export const ROUNDS = 7;

/** Where a lap of saʿy starts and ends: odd laps Safa → Marwah, even laps back (Rule 335). */
export function sayLap(n: number): { from: 'safa' | 'marwah'; to: 'safa' | 'marwah' } {
  return n % 2 === 1 ? { from: 'safa', to: 'marwah' } : { from: 'marwah', to: 'safa' };
}

/* Progress through a rite, on this device: which steps are done, and the round counter. */
const KEY = 'hl:hajj';
export interface HajjProgress {
  done: Record<Rite, string[]>;
}

export function readProgress(): HajjProgress {
  const empty: HajjProgress = {
    done: { 'umrah-tamattu': [], 'hajj-tamattu': [], 'umrah-mufradah': [] },
  };
  if (typeof localStorage === 'undefined') return empty;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<HajjProgress> | null;
    for (const r of RITES) {
      const list = v?.done?.[r];
      if (Array.isArray(list))
        empty.done[r] = list.filter((k): k is string => typeof k === 'string');
    }
  } catch {
    /* start again */
  }
  return empty;
}

export function toggleStep(p: HajjProgress, rite: Rite, key: string): HajjProgress {
  const list = p.done[rite];
  const next = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
  return { done: { ...p.done, [rite]: next } };
}

export function writeProgress(p: HajjProgress) {
  localStorage.setItem(KEY, JSON.stringify(p));
}
