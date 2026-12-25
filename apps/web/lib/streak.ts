'use client';

import { useEffect, useState } from 'react';

/*
 * Reading streak and daily goal, on this device only. Each opened chapter, hadith or page counts
 * once per day (by its link); the streak is the run of days, ending today or yesterday, on which
 * at least one was read.
 */
const KEY = 'hl:streak';
const KEEP_DAYS = 400;
export const GOALS = [1, 3, 5, 10] as const;

interface Store {
  /** Local date (YYYY-MM-DD) → links read that day. */
  days: Record<string, string[]>;
  goal: number;
}

export function dayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function read(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Store | null;
    if (s && typeof s === 'object' && s.days) return { days: s.days, goal: Number(s.goal) || 3 };
  } catch {
    /* start again */
  }
  return { days: {}, goal: 3 };
}

function write(s: Store) {
  const keys = Object.keys(s.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete s.days[k];
  localStorage.setItem(KEY, JSON.stringify(s));
  window.dispatchEvent(new Event('hl:streak'));
}

export function recordRead(href: string, now = new Date()) {
  const s = read();
  const k = dayKey(now);
  const list = (s.days[k] ??= []);
  if (!list.includes(href)) {
    list.push(href);
    write(s);
  }
}

export function setGoal(goal: number) {
  write({ ...read(), goal });
}

/** Days in a row with reading, counting back from today (or from yesterday if not yet today). */
export function streakOf(days: Record<string, string[]>, now = new Date()): number {
  const has = (d: Date) => (days[dayKey(d)]?.length ?? 0) > 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!has(d)) d.setDate(d.getDate() - 1);
  let n = 0;
  while (has(d)) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function useStreak() {
  const [s, setS] = useState<{
    today: number;
    goal: number;
    streak: number;
    week: boolean[];
  } | null>(null);
  useEffect(() => {
    const load = () => {
      const st = read();
      const now = new Date();
      const week = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
        return (st.days[dayKey(d)]?.length ?? 0) > 0;
      });
      setS({
        today: st.days[dayKey(now)]?.length ?? 0,
        goal: st.goal,
        streak: streakOf(st.days, now),
        week,
      });
    };
    load();
    window.addEventListener('hl:streak', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('hl:streak', load);
      window.removeEventListener('storage', load);
    };
  }, []);
  return s;
}
