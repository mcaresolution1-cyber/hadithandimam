'use client';

import { useEffect, useState } from 'react';
import { CloudSun, Moon, MoonStar, Settings2, Sun, Sunrise } from 'lucide-react';
import { Card, Skeleton } from '@hl/ui';
import { BottomSheet, Toggle } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { alertPrayers, dateIn, formatTime, useWorship } from '@/lib/place';
import {
  LISTED,
  PRAYER_AR,
  PRAYER_METHODS,
  arcProgress,
  dayPart,
  nextPrayer,
  prayerTimes,
  type Prayer,
  type PrayerMethod,
} from '@/lib/prayer';
import { PlacePicker } from './PlacePicker';

/** The clock, ticking every `stepMs`, so countdowns stay current while the page is open. */
export function useNow(stepMs = 30_000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

export function untilText(locale: Locale, ms: number) {
  const t = translator(locale);
  const mins = Math.max(0, Math.round(ms / 60000));
  return t('prayer.in', { h: Math.floor(mins / 60), m: mins % 60 });
}

/** 01:42:18 */
export function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

const ICONS: Record<Prayer, typeof Sun> = {
  fajr: MoonStar,
  sunrise: Sunrise,
  dhuhr: Sun,
  asr: CloudSun,
  sunset: Sunrise,
  maghrib: Moon,
  isha: MoonStar,
  midnight: Moon,
};

/** A thin arc across the card with a glowing dot where the sun (or the night) has got to. */
function SunArc({ f, night, label }: { f: number; night: boolean; label: string }) {
  // Half an ellipse from (12, 56) to (308, 56), peaking at y=10.
  const a = Math.PI * (1 - f);
  const x = 160 + 148 * Math.cos(a);
  const y = 56 - 46 * Math.sin(a);
  return (
    <svg className="sun-arc" viewBox="0 0 320 64" role="img" aria-label={label}>
      <path d="M12 56 A148 46 0 0 1 308 56" className="sun-arc__track" />
      <path
        d="M12 56 A148 46 0 0 1 308 56"
        className="sun-arc__done"
        pathLength={1}
        strokeDasharray={`${f} 1`}
      />
      <line x1="4" y1="56.5" x2="316" y2="56.5" className="sun-arc__horizon" />
      <circle cx={x} cy={y} r="9" className="sun-arc__glow" />
      <circle cx={x} cy={y} r={night ? 3.5 : 4.5} className="sun-arc__dot" />
    </svg>
  );
}

/** Gear button in the header: the calculation method in a sheet, off the main screen. */
export function MethodButton({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings, update } = useWorship();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={t('prayer.settings')}
        onClick={() => setOpen(true)}
      >
        <Settings2 size={18} strokeWidth={1.5} aria-hidden />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('prayer.method')}>
        <h2 className="hl-sheet__title">{t('prayer.method')}</h2>
        <ul className="hl-grouped" role="listbox" aria-label={t('prayer.method')}>
          {(Object.keys(PRAYER_METHODS) as PrayerMethod[]).map((m) => {
            const on = settings?.method === m;
            return (
              <li key={m} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  className="hl-grouped__row"
                  onClick={() => {
                    update({ method: m });
                    setOpen(false);
                  }}
                >
                  <span className="hl-grouped__main">
                    <span>{PRAYER_METHODS[m].label}</span>
                    <small>
                      {m === 'leva' ? "Shia Ithna-Ashari (Ja'fari)" : 'Institute of Geophysics'}
                    </small>
                  </span>
                  {on ? (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 18 18"
                      aria-hidden
                      className="hl-check"
                    >
                      <path
                        d="M3.5 9.5 7.5 13 14.5 5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="sheet-note">{t('prayer.methodNote')}</p>
      </BottomSheet>
    </>
  );
}

export function PrayerTimesView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings, update } = useWorship();
  const now = useNow(1000);
  const [notice, setNotice] = useState<string | null>(null);
  if (!settings || !now) return <Skeleton lines={6} />;
  const place = settings.place;
  if (!place)
    return (
      <Card>
        <p style={{ marginTop: 0 }}>{t('prayer.setPlace')}</p>
        <PlacePicker locale={locale} />
      </Card>
    );
  const day = dateIn(place.tz, now);
  const times = prayerTimes(day, place.lat, place.lng, settings.method);
  const next = nextPrayer(now, place.lat, place.lng, settings.method);
  const arc = arcProgress(now, place.lat, place.lng, settings.method);
  const part = dayPart(now, prayerTimes(now, place.lat, place.lng, settings.method));
  const ringing = alertPrayers(settings);
  const fmt = (d: Date) => formatTime(d, place.tz, locale);
  const pct = Math.round(arc.f * 100);

  const setAlert = async (p: Prayer, on: boolean) => {
    setNotice(null);
    const nextSet = on ? [...new Set([...ringing, p])] : ringing.filter((x) => x !== p);
    if (on) {
      if (typeof Notification === 'undefined') return setNotice(t('prayer.notifUnsupported'));
      const perm =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      if (perm !== 'granted') return setNotice(t('prayer.notifDenied'));
    }
    update({ adhanFor: nextSet, adhanAlerts: nextSet.length > 0 });
  };

  return (
    <div className="hl-stack prayer-screen">
      <section className={`prayer-hero prayer-hero--${part}`} aria-live="polite">
        <p className="prayer-hero__label">{t('prayer.nextLabel')}</p>
        <p className="prayer-hero__name">
          <span>{t(`prayer.${next.prayer}`)}</span>
          <span lang="ar" className="prayer-hero__ar">
            {PRAYER_AR[next.prayer]}
          </span>
        </p>
        <p
          className="prayer-hero__count hl-tabular"
          aria-label={untilText(locale, next.at.getTime() - now.getTime())}
        >
          {countdown(next.at.getTime() - now.getTime())}
        </p>
        <p className="prayer-hero__at hl-tabular">
          {t('prayer.next', { prayer: t(`prayer.${next.prayer}`), time: fmt(next.at) })}
        </p>
        <SunArc
          f={arc.f}
          night={arc.night}
          label={t(arc.night ? 'prayer.arcNight' : 'prayer.arcDay', { pct })}
        />
      </section>

      {notice ? (
        <p role="alert" className="inline-pill">
          {notice}
        </p>
      ) : null}

      <ul className="hl-grouped prayer-list" aria-label={t('prayer.title')}>
        {LISTED.map((p) => {
          const Icon = ICONS[p];
          const active = p === next.prayer && times[p].getTime() === next.at.getTime();
          return (
            <li key={p} className="prayer-row" aria-current={active ? 'time' : undefined}>
              <Icon size={18} strokeWidth={1.5} aria-hidden className="prayer-row__icon" />
              <span className="prayer-row__name">{t(`prayer.${p}`)}</span>
              <time className="prayer-row__time hl-tabular" dateTime={times[p].toISOString()}>
                {fmt(times[p])}
              </time>
              <Toggle
                checked={ringing.includes(p)}
                label={t('prayer.alertFor', { prayer: t(`prayer.${p}`) })}
                onChange={(on) => void setAlert(p, on)}
              />
            </li>
          );
        })}
      </ul>
      <p className="prayer-foot hl-tabular">
        {t('prayer.footer', { sunset: fmt(times.sunset), midnight: fmt(times.midnight) })}
      </p>
    </div>
  );
}
