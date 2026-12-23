'use client';

import { useEffect, useState } from 'react';
import { Navigation } from 'lucide-react';
import { Button, Card, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { useWorship } from '@/lib/place';
import { SHRINES, bearingTo, qibla } from '@/lib/prayer';
import { PlacePicker } from './PlacePicker';

type OrientationEvt = DeviceOrientationEvent & { webkitCompassHeading?: number };
type PermissionCapable = { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * Qibla bearing from the saved place, with a live compass where the device has one (iOS asks for
 * permission; Android gives `deviceorientationabsolute`), and the direction to the shrines.
 */
export function QiblaView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings } = useWorship();
  const [heading, setHeading] = useState<number | null>(null);
  const [noSensor, setNoSensor] = useState(false);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    if (!listening) return;
    let got = false;
    const on = (e: Event) => {
      const ev = e as OrientationEvt;
      const h =
        ev.webkitCompassHeading ??
        (ev.absolute && ev.alpha != null ? (360 - ev.alpha) % 360 : null);
      if (h != null) {
        got = true;
        setHeading(h);
      }
    };
    window.addEventListener('deviceorientationabsolute', on);
    window.addEventListener('deviceorientation', on);
    const timer = setTimeout(() => !got && setNoSensor(true), 3000);
    return () => {
      window.removeEventListener('deviceorientationabsolute', on);
      window.removeEventListener('deviceorientation', on);
      clearTimeout(timer);
    };
  }, [listening]);

  if (!settings) return <Skeleton lines={4} />;
  if (!settings.place)
    return (
      <Card>
        <p style={{ marginTop: 0 }}>{t('prayer.setPlace')}</p>
        <PlacePicker locale={locale} />
      </Card>
    );
  const { lat, lng, name } = settings.place;
  const q = qibla(lat, lng);
  const arrow = heading == null ? q : (q - heading + 360) % 360;
  return (
    <div className="hl-stack">
      <Card className="qibla-card">
        <p className="hl-muted" style={{ marginTop: 0 }}>
          {name}
        </p>
        <div
          className="qibla-dial"
          role="img"
          aria-label={t('qibla.bearing', { deg: Math.round(q) })}
        >
          <span className="qibla-dial__n" aria-hidden>
            N
          </span>
          <Navigation
            className="qibla-dial__arrow"
            style={{ transform: `rotate(${arrow - 45}deg)` }}
            size={96}
            strokeWidth={1.25}
            aria-hidden
          />
        </div>
        <p className="qibla-deg">{t('qibla.bearing', { deg: Math.round(q) })}</p>
        {heading != null ? (
          <p className="hl-muted">{t('qibla.turn')}</p>
        ) : noSensor ? (
          <p className="hl-muted">{t('qibla.noCompass')}</p>
        ) : (
          <Button
            onClick={async () => {
              const D = (globalThis as unknown as { DeviceOrientationEvent?: PermissionCapable })
                .DeviceOrientationEvent;
              if (D?.requestPermission) {
                const p = await D.requestPermission().catch(() => 'denied' as const);
                if (p !== 'granted') return setNoSensor(true);
              }
              setListening(true);
            }}
          >
            {t('qibla.compass')}
          </Button>
        )}
      </Card>
      <Card>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>{t('qibla.shrines')}</h2>
        <ul className="hl-list">
          {SHRINES.map((s) => {
            const b = bearingTo(lat, lng, s.lat, s.lng);
            return (
              <li key={s.id} className="shrine-row">
                <span>{t(`shrine.${s.id}`)}</span>
                <span className="hl-muted">
                  {Math.round(b.bearing)}° ·{' '}
                  {t('qibla.km', { km: Math.round(b.km).toLocaleString(locale) })}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
