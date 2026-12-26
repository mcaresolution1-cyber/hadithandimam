'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Navigation } from 'lucide-react';
import { UiLink } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { SHRINES, distanceKm, mapsHref, type PlaceGroup } from '@/lib/holy-places';
import { useWorship } from '@/lib/place';
import { bearingTo } from '@/lib/prayer';
import { PlacesMap } from './PlacesMap';

const GROUPS: PlaceGroup[] = ['iraq', 'iran', 'syria', 'hejaz'];

/**
 * The shrines of the Ahl al-Bayt and the holy mosques, by country: a map, how far each is from
 * the reader's place and in which direction, a link to open it in maps, and the ziyarat texts
 * in the library that are read there.
 */
export function ZiyaratPlaces({
  locale,
  titles,
}: {
  locale: Locale;
  /** Ziyarat slug → title in the reader's language, from the library. */
  titles: Record<string, string>;
}) {
  const t = translator(locale);
  const { settings } = useWorship();
  const [group, setGroup] = useState<PlaceGroup>('iraq');
  const [active, setActive] = useState<string | null>(null);
  const places = SHRINES.filter((p) => p.group === group);
  // The region on its own when it has more than one city; otherwise all of them, for context.
  const zoomed = new Set(places.map((p) => p.city.en)).size > 1;
  const me = settings?.place;
  const nm = (n: Record<'en' | 'ur' | 'ar', string>) => n[locale];
  const fmtKm = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });

  return (
    <div className="hl-stack places">
      <div className="hl-cluster" role="group" aria-label={t('pilgrim.region')}>
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            className="hl-chip"
            aria-pressed={g === group}
            data-selected={g === group ? '' : undefined}
            onClick={() => {
              setGroup(g);
              setActive(null);
            }}
          >
            {t(`pilgrim.group.${g}`)}
          </button>
        ))}
      </div>

      <PlacesMap
        locale={locale}
        places={zoomed ? places : SHRINES}
        active={active}
        labelOf={(p) => nm(p.city).split('،')[0]!.split(',')[0]!}
        dim={(p) => p.group !== group}
        onPick={(id) => {
          const p = SHRINES.find((s) => s.id === id)!;
          if (p.group) setGroup(p.group);
          setActive(id);
          requestAnimationFrame(() =>
            document
              .getElementById(`place-${id}`)
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
          );
        }}
        label={
          zoomed ? t('pilgrim.mapOf', { region: t(`pilgrim.group.${group}`) }) : t('pilgrim.mapAll')
        }
        height={300}
      />

      <ul className="places-list">
        {places.map((p) => {
          const km = me ? distanceKm(me.lat, me.lng, p.lat, p.lng) : null;
          const deg = me ? bearingTo(me.lat, me.lng, p.lat, p.lng).bearing : null;
          return (
            <li
              key={p.id}
              id={`place-${p.id}`}
              className="places-card"
              data-active={p.id === active || undefined}
              data-testid={`place-${p.id}`}
            >
              <div className="places-card__head">
                <div>
                  <h3 className="places-card__name">{nm(p.name)}</h3>
                  <p className="places-card__city">
                    {nm(p.city)}
                    {locale !== 'ar' ? (
                      <span lang="ar" className="places-card__ar">
                        {' '}
                        · {p.name.ar}
                      </span>
                    ) : null}
                  </p>
                </div>
                {km != null && deg != null ? (
                  <p
                    className="places-card__far hl-tabular"
                    aria-label={t('pilgrim.far', { km: fmtKm.format(km), deg: Math.round(deg) })}
                  >
                    <Navigation
                      size={14}
                      aria-hidden
                      style={{ transform: `rotate(${deg - 45}deg)` }}
                    />
                    {t('pilgrim.km', { n: fmtKm.format(km) })}
                  </p>
                ) : null}
              </div>
              {p.ziyarat?.length ? (
                <ul className="places-card__ziyarat">
                  {p.ziyarat
                    .filter((s) => titles[s])
                    .map((s) => (
                      <li key={s}>
                        <Link href={`/${locale}/duas/${s}`}>{titles[s]}</Link>
                      </li>
                    ))}
                </ul>
              ) : null}
              <p className="places-card__actions">
                <UiLink href={mapsHref(p)} target="_blank" rel="noreferrer">
                  {t('pilgrim.openMap')}
                </UiLink>
              </p>
            </li>
          );
        })}
      </ul>
      <p className="sheet-note">
        {me ? t('pilgrim.fromPlace', { place: me.name }) : t('pilgrim.setPlace')}{' '}
        {t('pilgrim.coords')}
      </p>
      <p className="sheet-note">
        <Link href={`/${locale}/duas?kind=ziyarat`}>{t('pilgrim.allZiyarat')}</Link>
      </p>
    </div>
  );
}
