'use client';

import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { Button } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { CITIES, deviceZone, locate, useWorship } from '@/lib/place';

/** "Use my location" or a city from the list; saved on this device only. */
export function PlacePicker({ locale, onDone }: { locale: Locale; onDone?: () => void }) {
  const t = translator(locale);
  const { update } = useWorship();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="hl-stack place-picker">
      <Button
        variant="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const { lat, lng } = await locate();
            update({ place: { name: t('prayer.myLocation'), lat, lng, tz: deviceZone() } });
            onDone?.();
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
        <MapPin size={18} strokeWidth={1.5} aria-hidden /> {t('prayer.useLocation')}
      </Button>
      {error ? (
        <p role="alert" className="hl-muted" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      <label className="hl-field">
        <span className="hl-muted">{t('prayer.orCity')}</span>
        <select
          className="hl-input"
          defaultValue=""
          aria-label={t('prayer.city')}
          onChange={(e) => {
            const c = CITIES.find((x) => x.name === e.target.value);
            if (c) {
              update({ place: c });
              onDone?.();
            }
          }}
        >
          <option value="" disabled>
            {t('prayer.city')}
          </option>
          {CITIES.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
