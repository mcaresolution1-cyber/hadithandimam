'use client';

import { useCallback, useEffect, useState } from 'react';
import { ADHAN_PRAYERS, type Prayer, type PrayerMethod } from './prayer';

/*
 * Where the reader is, and their worship settings, kept on this device only (no account, no
 * server): coordinates from the browser or a chosen city, the prayer method, the Hijri offset for
 * local moon sighting, and which alerts are on.
 */
export interface Place {
  name: string;
  lat: number;
  lng: number;
  /** IANA zone the times are shown in. */
  tz: string;
}

export interface WorshipSettings {
  place: Place | null;
  method: PrayerMethod;
  hijriOffset: number;
  adhanAlerts: boolean;
  /** Which times ring, chosen per row on the prayer screen. Unset: the three adhan times. */
  adhanFor?: Prayer[];
  occasionAlerts: boolean;
  /** Occasion ids with a day-before reminder (the bell in the calendar). */
  occasionBells?: string[];
  /** 24-hour (default) or 12-hour clock for prayer times. */
  clock?: '24' | '12';
}

/** The prayers that alert, honouring the older all-or-nothing switch. */
export function alertPrayers(s: WorshipSettings): Prayer[] {
  if (s.adhanFor) return s.adhanFor;
  return s.adhanAlerts ? [...ADHAN_PRAYERS] : [];
}

const KEY = 'hl:worship';
const DEFAULTS: WorshipSettings = {
  place: null,
  method: 'leva',
  hijriOffset: 0,
  adhanAlerts: false,
  occasionAlerts: false,
};

export function readWorship(): WorshipSettings {
  if (typeof localStorage === 'undefined') return DEFAULTS;
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as object) };
  } catch {
    return DEFAULTS;
  }
}

export function useWorship() {
  const [s, setS] = useState<WorshipSettings | null>(null);
  useEffect(() => {
    setS(readWorship());
    const on = () => setS(readWorship());
    window.addEventListener('hl:worship', on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener('hl:worship', on);
      window.removeEventListener('storage', on);
    };
  }, []);
  const update = useCallback((patch: Partial<WorshipSettings>) => {
    const next = { ...readWorship(), ...patch };
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('hl:worship'));
  }, []);
  return { settings: s, update };
}

export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/** The browser's position; rejects with a reason the page can show. */
export function locate(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable')),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600_000 },
    );
  });
}

/** Cities with large Shia communities, for readers who would rather not share their location. */
export const CITIES: readonly Place[] = [
  { name: 'Karachi', lat: 24.8607, lng: 67.0011, tz: 'Asia/Karachi' },
  { name: 'Lahore', lat: 31.5204, lng: 74.3587, tz: 'Asia/Karachi' },
  { name: 'Islamabad', lat: 33.6844, lng: 73.0479, tz: 'Asia/Karachi' },
  { name: 'Peshawar', lat: 34.0151, lng: 71.5249, tz: 'Asia/Karachi' },
  { name: 'Quetta', lat: 30.1798, lng: 66.975, tz: 'Asia/Karachi' },
  { name: 'Lucknow', lat: 26.8467, lng: 80.9462, tz: 'Asia/Kolkata' },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777, tz: 'Asia/Kolkata' },
  { name: 'Hyderabad (India)', lat: 17.385, lng: 78.4867, tz: 'Asia/Kolkata' },
  { name: 'Delhi', lat: 28.6139, lng: 77.209, tz: 'Asia/Kolkata' },
  { name: 'Dhaka', lat: 23.8103, lng: 90.4125, tz: 'Asia/Dhaka' },
  { name: 'Najaf', lat: 31.9959, lng: 44.3145, tz: 'Asia/Baghdad' },
  { name: 'Karbala', lat: 32.6165, lng: 44.0325, tz: 'Asia/Baghdad' },
  { name: 'Baghdad', lat: 33.3152, lng: 44.3661, tz: 'Asia/Baghdad' },
  { name: 'Qum', lat: 34.6416, lng: 50.8788, tz: 'Asia/Tehran' },
  { name: 'Mashhad', lat: 36.288, lng: 59.6157, tz: 'Asia/Tehran' },
  { name: 'Tehran', lat: 35.6892, lng: 51.389, tz: 'Asia/Tehran' },
  { name: 'Beirut', lat: 33.8938, lng: 35.5018, tz: 'Asia/Beirut' },
  { name: 'Manama', lat: 26.2285, lng: 50.586, tz: 'Asia/Bahrain' },
  { name: 'Kuwait City', lat: 29.3759, lng: 47.9774, tz: 'Asia/Kuwait' },
  { name: 'Dubai', lat: 25.2048, lng: 55.2708, tz: 'Asia/Dubai' },
  { name: 'Muscat', lat: 23.588, lng: 58.3829, tz: 'Asia/Muscat' },
  { name: 'Doha', lat: 25.2854, lng: 51.531, tz: 'Asia/Qatar' },
  { name: 'Qatif', lat: 26.5196, lng: 50.0115, tz: 'Asia/Riyadh' },
  { name: 'Madina', lat: 24.4672, lng: 39.6111, tz: 'Asia/Riyadh' },
  { name: 'Makkah', lat: 21.3891, lng: 39.8579, tz: 'Asia/Riyadh' },
  { name: 'Baku', lat: 40.4093, lng: 49.8671, tz: 'Asia/Baku' },
  { name: 'Istanbul', lat: 41.0082, lng: 28.9784, tz: 'Europe/Istanbul' },
  { name: 'Kabul', lat: 34.5553, lng: 69.2075, tz: 'Asia/Kabul' },
  { name: 'Dar es Salaam', lat: -6.7924, lng: 39.2083, tz: 'Africa/Dar_es_Salaam' },
  { name: 'Nairobi', lat: -1.2921, lng: 36.8219, tz: 'Africa/Nairobi' },
  { name: 'London', lat: 51.5074, lng: -0.1278, tz: 'Europe/London' },
  { name: 'Birmingham', lat: 52.4862, lng: -1.8904, tz: 'Europe/London' },
  { name: 'Manchester', lat: 53.4808, lng: -2.2426, tz: 'Europe/London' },
  { name: 'Paris', lat: 48.8566, lng: 2.3522, tz: 'Europe/Paris' },
  { name: 'Hamburg', lat: 53.5511, lng: 9.9937, tz: 'Europe/Berlin' },
  { name: 'Stockholm', lat: 59.3293, lng: 18.0686, tz: 'Europe/Stockholm' },
  { name: 'Toronto', lat: 43.6532, lng: -79.3832, tz: 'America/Toronto' },
  { name: 'New York', lat: 40.7128, lng: -74.006, tz: 'America/New_York' },
  { name: 'Dearborn', lat: 42.3223, lng: -83.1763, tz: 'America/Detroit' },
  { name: 'Houston', lat: 29.7604, lng: -95.3698, tz: 'America/Chicago' },
  { name: 'Los Angeles', lat: 34.0522, lng: -118.2437, tz: 'America/Los_Angeles' },
  { name: 'Sydney', lat: -33.8688, lng: 151.2093, tz: 'Australia/Sydney' },
  { name: 'Melbourne', lat: -37.8136, lng: 144.9631, tz: 'Australia/Melbourne' },
];

export function formatTime(
  d: Date,
  tz: string,
  locale: string,
  clock: '24' | '12' | undefined = typeof window === 'undefined' ? undefined : readWorship().clock,
): string {
  const h12 = clock === '12';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    hour: h12 ? 'numeric' : '2-digit',
    minute: '2-digit',
    hourCycle: h12 ? 'h12' : 'h23',
    timeZone: tz,
  }).format(d);
}

/** The calendar date in a zone, as a local Date (for computing that place's day). */
export function dateIn(tz: string, at = new Date()): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return new Date(Number(p.year), Number(p.month) - 1, Number(p.day));
}
