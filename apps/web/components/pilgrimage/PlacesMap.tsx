'use client';

import { translator, type Locale } from '@hl/shared';
import { project, type HolyPlace } from '@/lib/holy-places';
import { layoutMarkers } from '@/lib/map-layout';

/**
 * A drawn map of a few places (no map tiles, so nothing is fetched and it works offline):
 * north up, a scale bar, the places as dots with names, an optional route between them in
 * order. Places that would sit on top of each other share one marker, and each label goes
 * where it overlaps nothing.
 */
export function PlacesMap({
  locale,
  places,
  active,
  route,
  onPick,
  labelOf,
  dim,
  label,
  height = 260,
}: {
  locale: Locale;
  places: readonly HolyPlace[];
  active?: string | null;
  /** Place ids joined by a dashed line, in order. */
  route?: readonly string[];
  onPick?: (id: string) => void;
  /** What to write beside a marker; the place's name by default. */
  labelOf?: (p: HolyPlace) => string;
  /** Places drawn faintly. */
  dim?: (p: HolyPlace) => boolean;
  label: string;
  height?: number;
}) {
  const t = translator(locale);
  const W = 360;
  const H = height;
  const { at, pxPerKm } = project(places, W, H, 30);
  const text = labelOf ?? ((p: HolyPlace) => (locale === 'en' ? p.name.en : p.name[locale]));
  const markers = layoutMarkers(
    places.map((p) => ({ id: p.id, label: text(p), ...at(p) })),
    W,
    H,
    { charPx: locale === 'en' ? 5.6 : 5.2 },
  );
  // A round scale-bar length that fits about a quarter of the width.
  const target = W / 4 / pxPerKm;
  const km = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].reduce((best, k) =>
    Math.abs(k - target) < Math.abs(best - target) ? k : best,
  );
  const byId = new Map(places.map((p) => [p.id, p]));
  const routePts = (route ?? [])
    .map((id) => byId.get(id))
    .filter((p): p is HolyPlace => !!p)
    .map(at);
  return (
    <figure className="places-map">
      <svg viewBox={`0 0 ${W} ${H}`} role={onPick ? 'group' : 'img'} aria-label={label}>
        <defs>
          <pattern id="pm-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" fill="none" className="places-map__grid" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#pm-grid)" />
        {routePts.length > 1 ? (
          <polyline
            points={routePts.map((p) => `${p.x},${p.y}`).join(' ')}
            className="places-map__route"
          />
        ) : null}
        {markers.map((m) => {
          const on = !!active && m.ids.includes(active);
          const faint = !on && dim ? m.ids.every((id) => dim(byId.get(id)!)) : false;
          const pick = onPick ? () => onPick(m.ids[0]!) : undefined;
          return (
            <g
              key={m.ids.join()}
              className="places-map__pt"
              data-active={on || undefined}
              data-dim={faint || undefined}
              onClick={pick}
              role={pick ? 'button' : undefined}
              tabIndex={pick ? 0 : undefined}
              aria-label={pick ? m.label : undefined}
              onKeyDown={
                pick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        pick();
                      }
                    }
                  : undefined
              }
            >
              <circle cx={m.x} cy={m.y} r={14} className="places-map__hit" />
              <circle cx={m.x} cy={m.y} r={on ? 9 : 6} className="places-map__halo" />
              <circle cx={m.x} cy={m.y} r={on ? 5 : 3.5} className="places-map__dot" />
              {m.text ? (
                <text
                  x={m.text.x}
                  y={m.text.y}
                  textAnchor={m.text.anchor}
                  className="places-map__label"
                >
                  {m.label}
                </text>
              ) : null}
            </g>
          );
        })}
        <g className="places-map__north" transform={`translate(${W - 18} 20)`} aria-hidden>
          <path d="M0 -10 L5 5 L0 2 L-5 5 Z" />
          <text y="16" textAnchor="middle">
            N
          </text>
        </g>
        <g className="places-map__scale" transform={`translate(14 ${H - 14})`} aria-hidden>
          <line x1="0" x2={km * pxPerKm} y1="0" y2="0" />
          <line x1="0" x2="0" y1="-4" y2="4" />
          <line x1={km * pxPerKm} x2={km * pxPerKm} y1="-4" y2="4" />
          <text x={(km * pxPerKm) / 2} y="-6" textAnchor="middle">
            {t('pilgrim.km', { n: km })}
          </text>
        </g>
      </svg>
      <figcaption className="places-map__cap">{t('pilgrim.mapNote')}</figcaption>
    </figure>
  );
}
