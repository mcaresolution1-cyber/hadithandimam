'use client';

import { useMemo, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { BottomSheet } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { CITIES, deviceZone, locate, useWorship, type Place } from '@/lib/place';

/** The region part of a time zone, for the line under each city ("Asia", "Europe"). */
const region = (tz: string) => tz.split('/')[0]!.replace('_', ' ');

/**
 * "Use my location", a search field and the city list, with a check on the current place. Saved
 * on this device only. Shown inline when no place is set yet, and inside the city sheet.
 */
export function PlacePicker({ locale, onDone }: { locale: Locale; onDone?: () => void }) {
  const t = translator(locale);
  const { settings, update } = useWorship();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? CITIES.filter((c) => c.name.toLowerCase().includes(needle)) : CITIES;
  }, [q]);
  const choose = (place: Place) => {
    update({ place });
    onDone?.();
  };
  const current = settings?.place?.name;
  return (
    <div className="place-picker">
      <ul className="hl-grouped">
        <li>
          <button
            type="button"
            className="hl-grouped__row place-picker__locate"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const { lat, lng } = await locate();
                choose({ name: t('prayer.myLocation'), lat, lng, tz: deviceZone() });
              } catch (e) {
                setError(
                  (e as Error).message === 'denied'
                    ? t('prayer.locDenied')
                    : t('prayer.locUnavailable'),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <LocateFixed size={18} strokeWidth={1.5} aria-hidden />
            <span className="hl-grouped__main">{t('prayer.useLocation')}</span>
          </button>
        </li>
      </ul>
      {error ? (
        <p role="alert" className="inline-pill">
          {error}
        </p>
      ) : null}
      <input
        type="search"
        className="hl-input hl-picker__search"
        aria-label={t('prayer.city')}
        placeholder={t('prayer.searchCity')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="hl-grouped" role="listbox" aria-label={t('prayer.city')}>
        {shown.map((c) => (
          <li key={c.name} role="none">
            <button
              type="button"
              role="option"
              aria-selected={c.name === current}
              className="hl-grouped__row"
              onClick={() => choose(c)}
            >
              <span className="hl-grouped__main">
                <span>{c.name}</span>
                <small>{region(c.tz)}</small>
              </span>
              {c.name === current ? (
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="hl-check">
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
        ))}
        {!shown.length ? <li className="hl-grouped__row hl-muted">{t('prayer.noCity')}</li> : null}
      </ul>
    </div>
  );
}

/** The compact city pill for a screen header; opens the city sheet. */
export function CityPill({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings } = useWorship();
  const [open, setOpen] = useState(false);
  const name = settings?.place?.name ?? t('prayer.city');
  return (
    <>
      <button
        type="button"
        className="pill-btn"
        aria-label={`${t('prayer.city')}: ${name}`}
        onClick={() => setOpen(true)}
      >
        <span>{name}</span>
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden>
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('prayer.city')}>
        <h2 className="hl-sheet__title">{t('prayer.city')}</h2>
        <PlacePicker locale={locale} onDone={() => setOpen(false)} />
      </BottomSheet>
    </>
  );
}
