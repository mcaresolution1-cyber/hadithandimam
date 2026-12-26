'use client';

import { useCallback, useEffect, useState } from 'react';
import { dayKey } from './streak';

/*
 * The reader's own prayer record, on this device only: which of the five prayers they have
 * marked as prayed each day, their count of prayers to make up (qadha), and whether they are
 * travelling (qasr) or at home (tamam).
 */
export const FARD = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type Fard = (typeof FARD)[number];
export const QADHA_KINDS = [...FARD, 'ayat'] as const;
export type QadhaKind = (typeof QADHA_KINDS)[number];
export type Travel = 'tamam' | 'qasr';

/** Rak'ahs of each daily prayer, at home and when the four-rak'ah prayers are shortened. */
export const RAKAH: Record<Fard, { tamam: number; qasr: number }> = {
  fajr: { tamam: 2, qasr: 2 },
  dhuhr: { tamam: 4, qasr: 2 },
  asr: { tamam: 4, qasr: 2 },
  maghrib: { tamam: 3, qasr: 3 },
  isha: { tamam: 4, qasr: 2 },
};

export interface SalahStore {
  /** Local date (YYYY-MM-DD) → prayers marked as prayed that day. */
  days: Record<string, Fard[]>;
  qadha: Record<QadhaKind, number>;
  /** Made-up prayers logged, per day, for the progress line. */
  madeUp: Record<string, number>;
  travel: Travel;
}

const KEY = 'hl:salah';
const KEEP_DAYS = 400;
export const EMPTY_QADHA: Record<QadhaKind, number> = {
  fajr: 0,
  dhuhr: 0,
  asr: 0,
  maghrib: 0,
  isha: 0,
  ayat: 0,
};

export function emptyStore(): SalahStore {
  return { days: {}, qadha: { ...EMPTY_QADHA }, madeUp: {}, travel: 'tamam' };
}

export function parseStore(raw: string | null): SalahStore {
  const s = emptyStore();
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<SalahStore> | null;
    if (!v || typeof v !== 'object') return s;
    if (v.days && typeof v.days === 'object')
      for (const [k, list] of Object.entries(v.days))
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(list))
          s.days[k] = FARD.filter((p) => list.includes(p));
    if (v.qadha && typeof v.qadha === 'object')
      for (const k of QADHA_KINDS) s.qadha[k] = clampCount((v.qadha as Record<string, unknown>)[k]);
    if (v.madeUp && typeof v.madeUp === 'object')
      for (const [k, n] of Object.entries(v.madeUp)) s.madeUp[k] = clampCount(n);
    if (v.travel === 'qasr') s.travel = 'qasr';
  } catch {
    /* start again */
  }
  return s;
}

function clampCount(n: unknown): number {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) ? Math.min(Math.max(v, 0), 999_999) : 0;
}

/** Mark or unmark one prayer on one day. */
export function togglePrayed(s: SalahStore, day: string, p: Fard): SalahStore {
  const list = s.days[day] ?? [];
  const next = list.includes(p)
    ? list.filter((x) => x !== p)
    : FARD.filter((x) => x === p || list.includes(x));
  const days = { ...s.days, [day]: next };
  const keys = Object.keys(days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete days[k];
  return { ...s, days };
}

/**
 * Change a qadha count. Lowering it by one with `made` logs one made-up prayer for today, so the
 * reader sees their progress; a plain correction does not.
 */
export function changeQadha(
  s: SalahStore,
  kind: QadhaKind,
  delta: number,
  opts: { made?: boolean; today?: string } = {},
): SalahStore {
  const before = s.qadha[kind];
  const after = clampCount(before + delta);
  const qadha = { ...s.qadha, [kind]: after };
  const madeUp = { ...s.madeUp };
  if (opts.made && after < before) {
    const k = opts.today ?? dayKey();
    madeUp[k] = (madeUp[k] ?? 0) + (before - after);
  }
  return { ...s, qadha, madeUp };
}

/**
 * An estimate of missed daily prayers between two dates (both included): one of each prayer per
 * day, minus days the reader says they did pray. Women may subtract days of haidh/nifas, which the
 * reader enters as days excused.
 */
export function estimateQadha(from: string, to: string, excusedDays = 0): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  const days = Math.round((b - a) / 86_400_000) + 1;
  return Math.max(0, days - Math.max(0, Math.floor(excusedDays)));
}

/** The last `n` days, oldest first, with how many of the five were marked. */
export function lastDays(s: SalahStore, n: number, now = new Date()) {
  const out: { day: string; done: Fard[] }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = dayKey(d);
    out.push({ day: k, done: s.days[k] ?? [] });
  }
  return out;
}

export function totalQadha(q: Record<QadhaKind, number>): number {
  return QADHA_KINDS.reduce((n, k) => n + q[k], 0);
}

export function readSalah(): SalahStore {
  if (typeof localStorage === 'undefined') return emptyStore();
  return parseStore(localStorage.getItem(KEY));
}

function writeSalah(s: SalahStore) {
  localStorage.setItem(KEY, JSON.stringify(s));
  window.dispatchEvent(new Event('hl:salah'));
}

/** The record, live across tabs, and a way to change it. Null until read on the device. */
export function useSalah() {
  const [s, setS] = useState<SalahStore | null>(null);
  useEffect(() => {
    const on = () => setS(readSalah());
    on();
    window.addEventListener('hl:salah', on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener('hl:salah', on);
      window.removeEventListener('storage', on);
    };
  }, []);
  const change = useCallback((f: (s: SalahStore) => SalahStore) => writeSalah(f(readSalah())), []);
  return { salah: s, change };
}
