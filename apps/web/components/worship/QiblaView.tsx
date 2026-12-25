'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, Card, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { useWorship } from '@/lib/place';
import { SHRINES, bearingTo } from '@/lib/prayer';
import { PlacePicker } from './PlacePicker';

type OrientationEvt = DeviceOrientationEvent & { webkitCompassHeading?: number };
type PermissionCapable = { requestPermission?: () => Promise<'granted' | 'denied'> };
type ShrineId = (typeof SHRINES)[number]['id'];

/** Degrees between two bearings, -180..180. */
const diff = (a: number, b: number) => ((a - b + 540) % 360) - 180;

const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);

/**
 * A compass dial: the ring turns with the phone (where it has a compass) so north stays north,
 * and the gold marker sits at the bearing of the chosen place: the Kaaba, or one of the shrines.
 * Within 3° of it the marker glows and the phone gives one short buzz.
 */
function Dial({
  target,
  heading,
  label,
}: {
  target: number;
  heading: number | null;
  label: string;
}) {
  const ring = heading == null ? 0 : -heading;
  const aligned = heading != null && Math.abs(diff(target, heading)) <= 3;
  const was = useRef(false);
  useEffect(() => {
    if (aligned && !was.current) navigator.vibrate?.(15);
    was.current = aligned;
  }, [aligned]);
  return (
    <div className={aligned ? 'qibla-dial is-aligned' : 'qibla-dial'} role="img" aria-label={label}>
      <svg viewBox="-110 -110 220 220" className="qibla-dial__svg">
        <g className="qibla-dial__ring" style={{ transform: `rotate(${ring}deg)` }}>
          <circle r="100" className="qibla-dial__face" />
          {TICKS.map((d) => (
            <line
              key={d}
              x1="0"
              y1={-100}
              x2="0"
              y2={d % 90 === 0 ? -88 : d % 30 === 0 ? -91 : -95}
              className={d % 30 === 0 ? 'qibla-dial__tick is-major' : 'qibla-dial__tick'}
              transform={`rotate(${d})`}
            />
          ))}
          {(['N', 'E', 'S', 'W'] as const).map((c, i) => (
            <text
              key={c}
              className={c === 'N' ? 'qibla-dial__card is-n' : 'qibla-dial__card'}
              transform={`rotate(${i * 90}) translate(0 -74) rotate(${-i * 90 - ring})`}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {c}
            </text>
          ))}
          <g transform={`rotate(${target})`}>
            <line x1="0" y1="-60" x2="0" y2="-20" className="qibla-dial__ray" />
            <g transform="translate(0 -84)">
              <circle r="12" className="qibla-dial__halo" />
              <rect
                x="-6.5"
                y="-6.5"
                width="13"
                height="13"
                rx="1.5"
                className="qibla-dial__kaaba"
              />
              <line x1="-6.5" y1="-2.5" x2="6.5" y2="-2.5" className="qibla-dial__band" />
            </g>
          </g>
        </g>
        {/* The phone's own direction: always straight up. */}
        <path d="M0 -58 L7 -40 L0 -45 L-7 -40 Z" className="qibla-dial__needle" />
        <circle r="4" className="qibla-dial__hub" />
      </svg>
    </div>
  );
}

/**
 * Qibla bearing from the saved place, with a live compass where the device has one (iOS asks for
 * permission; Android gives `deviceorientationabsolute`), and the same for the shrines.
 */
export function QiblaView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings } = useWorship();
  const [heading, setHeading] = useState<number | null>(null);
  const [noSensor, setNoSensor] = useState(false);
  const [listening, setListening] = useState(false);
  const [target, setTarget] = useState<ShrineId>('kaaba');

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
  const { lat, lng } = settings.place;
  const all = SHRINES.map((s) => ({ ...s, ...bearingTo(lat, lng, s.lat, s.lng) }));
  const sel = all.find((s) => s.id === target)!;
  const deg = Math.round(sel.bearing);
  const km = (n: number) => t('qibla.km', { km: Math.round(n).toLocaleString(locale) });
  return (
    <div className="hl-stack qibla-screen">
      <section className="qibla-card">
        <Dial
          target={sel.bearing}
          heading={heading}
          label={`${t(`shrine.${sel.id}`)}: ${t('qibla.bearing', { deg })}`}
        />
        <p className="qibla-target">{t(`shrine.${sel.id}`)}</p>
        <p className="qibla-deg hl-tabular">{t('qibla.bearing', { deg })}</p>
        <p className="hl-muted hl-tabular qibla-km">{km(sel.km)}</p>
        {heading != null ? (
          <p className="hl-muted qibla-hint">{t('qibla.turnMarker')}</p>
        ) : noSensor ? (
          <p className="hl-muted qibla-hint">{t('qibla.noCompass')}</p>
        ) : (
          <Button
            variant="secondary"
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
      </section>
      <div className="shrine-pills no-scrollbar" role="radiogroup" aria-label={t('qibla.shrines')}>
        {all.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={s.id === target}
            className="shrine-pill"
            onClick={() => setTarget(s.id)}
          >
            <span>{t(`shrine.${s.id}`)}</span>
            <small className="hl-tabular">
              {Math.round(s.bearing)}° · {km(s.km)}
            </small>
          </button>
        ))}
      </div>
    </div>
  );
}
