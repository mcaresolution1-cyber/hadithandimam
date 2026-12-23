'use client';

import { useEffect, useState } from 'react';
import { Card, Skeleton } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { dateIn, formatTime, useWorship } from '@/lib/place';
import { PRAYERS, PRAYER_METHODS, nextPrayer, prayerTimes, type PrayerMethod } from '@/lib/prayer';
import { PlacePicker } from './PlacePicker';
import { AlertsToggle } from './Alerts';

/** Minutes ticking, so "next prayer" and its countdown stay current while the page is open. */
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

export function PrayerTimesView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings, update } = useWorship();
  const now = useNow();
  const [picking, setPicking] = useState(false);
  if (!settings || !now) return <Skeleton lines={6} />;
  const place = settings.place;
  if (!place || picking)
    return (
      <Card>
        <p style={{ marginTop: 0 }}>{t('prayer.setPlace')}</p>
        <PlacePicker locale={locale} onDone={() => setPicking(false)} />
      </Card>
    );
  const day = dateIn(place.tz, now);
  const times = prayerTimes(day, place.lat, place.lng, settings.method);
  const next = nextPrayer(now, place.lat, place.lng, settings.method);
  return (
    <div className="hl-stack">
      <Card>
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t('prayer.timesFor', { place: place.name })}</h2>
          <button type="button" className="hl-link-button" onClick={() => setPicking(true)}>
            {t('prayer.change')}
          </button>
        </div>
        <p className="next-prayer" aria-live="polite">
          {t('prayer.next', {
            prayer: t(`prayer.${next.prayer}`),
            time: formatTime(next.at, place.tz, locale),
          })}{' '}
          <span className="hl-muted">{untilText(locale, next.at.getTime() - now.getTime())}</span>
        </p>
        <table className="prayer-table">
          <tbody>
            {PRAYERS.map((p) => (
              <tr
                key={p}
                aria-current={p === next.prayer && times[p] === next.at ? 'time' : undefined}
              >
                <th scope="row">{t(`prayer.${p}`)}</th>
                <td>
                  <time dateTime={times[p].toISOString()}>
                    {formatTime(times[p], place.tz, locale)}
                  </time>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>{t('prayer.method')}</h2>
        <Segmented<PrayerMethod>
          label={t('prayer.method')}
          value={[settings.method]}
          onChange={([m]) => update({ method: m! })}
          options={(Object.keys(PRAYER_METHODS) as PrayerMethod[]).map((m) => ({
            value: m,
            label: PRAYER_METHODS[m].label,
          }))}
        />
        <p className="hl-muted" style={{ marginBottom: 0, fontSize: 14 }}>
          {t('prayer.methodNote')}
        </p>
      </Card>
      <Card>
        <AlertsToggle locale={locale} kind="adhan" />
      </Card>
    </div>
  );
}
