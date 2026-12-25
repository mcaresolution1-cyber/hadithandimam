'use client';

import { useEffect, useState } from 'react';
import { translator, toHijri, upcomingOccasions, type Locale } from '@hl/shared';
import { alertPrayers, formatTime, readWorship, useWorship } from '@/lib/place';
import { nextOf } from '@/lib/prayer';

/*
 * Adhan and occasion alerts while the app is open (a tab or the installed app). They use the
 * service worker's showNotification where there is one, so they look like the system's. Alerts
 * with the app closed need server push (VAPID keys) and are not claimed here.
 */

async function notify(title: string, body: string, tag: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  const opts = { body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' };
  if (reg) await reg.showNotification(title, opts);
  else new Notification(title, opts);
}

export function AlertsToggle({ locale, kind }: { locale: Locale; kind: 'adhan' | 'occasion' }) {
  const t = translator(locale);
  const { settings, update } = useWorship();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    setBlocked(typeof Notification !== 'undefined' && Notification.permission === 'denied');
  }, []);
  if (!settings) return null;
  const on = kind === 'adhan' ? settings.adhanAlerts : settings.occasionAlerts;
  const set = (v: boolean) => update(kind === 'adhan' ? { adhanAlerts: v } : { occasionAlerts: v });
  const unsupported = typeof Notification === 'undefined';
  return (
    <div className="hl-stack" style={{ gap: 6 }}>
      <label className="toggle-row">
        <input
          type="checkbox"
          checked={on}
          disabled={unsupported}
          onChange={async (e) => {
            if (!e.target.checked) return set(false);
            const p = await Notification.requestPermission();
            setBlocked(p === 'denied');
            set(p === 'granted');
          }}
        />
        <span>{kind === 'adhan' ? t('prayer.alerts') : t('cal.alerts')}</span>
      </label>
      {blocked ? (
        <p role="alert" className="hl-muted" style={{ margin: 0, fontSize: 14 }}>
          {t('prayer.notifDenied')}
        </p>
      ) : null}
      <p className="hl-muted" style={{ margin: 0, fontSize: 13 }}>
        {t('prayer.alertsNote')}
      </p>
    </div>
  );
}

/** Mounted once in the layout: schedules the next adhan and the day-before occasion reminder. */
export function AlertScheduler({ locale }: { locale: Locale }) {
  const { settings } = useWorship();
  useEffect(() => {
    if (!settings) return;
    const t = translator(locale);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const scheduleAdhan = () => {
      const s = readWorship();
      if (!s.place) return;
      const place = s.place;
      const next = nextOf(alertPrayers(s), new Date(), place.lat, place.lng, s.method);
      if (!next) return;
      const wait = next.at.getTime() - Date.now();
      // Timers longer than ~24 days overflow; the next prayer is always within a day.
      timers.push(
        setTimeout(
          () => {
            const name = t(`prayer.${next.prayer}`);
            void notify(
              t('prayer.alertTitle', { prayer: name }),
              `${formatTime(next.at, place.tz, locale)} · ${place.name}`,
              `adhan-${next.prayer}-${next.at.toISOString().slice(0, 10)}`,
            );
            scheduleAdhan();
          },
          Math.max(1000, wait),
        ),
      );
    };
    const checkOccasion = () => {
      const s = readWorship();
      const bells = new Set(s.occasionBells ?? []);
      if (!s.occasionAlerts && !bells.size) return;
      const today = new Date();
      const key = `hl:occasion-notified:${today.toDateString()}`;
      if (localStorage.getItem(key)) return;
      const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
      const up = upcomingOccasions(tomorrow, s.hijriOffset, 3, toHijri).filter(
        (u) =>
          u.date.getTime() === tomorrow.getTime() && (s.occasionAlerts || bells.has(u.occasion.id)),
      );
      if (!up.length) return;
      localStorage.setItem(key, '1');
      const lang = locale === 'ar' || locale === 'ur' ? locale : 'en';
      void notify(
        t('today.tomorrow'),
        up.map((u) => u.occasion.name[lang]).join(' · '),
        `occasion-${tomorrow.toDateString()}`,
      );
    };
    scheduleAdhan();
    checkOccasion();
    timers.push(setInterval(checkOccasion, 3600_000) as unknown as ReturnType<typeof setTimeout>);
    return () => timers.forEach((x) => clearTimeout(x));
  }, [settings, locale]);
  return null;
}
