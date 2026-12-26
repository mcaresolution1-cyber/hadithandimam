'use client';

import { useMemo } from 'react';
import { Card, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { upcomingEclipses, type LocalEclipse } from '@/lib/eclipse';
import { formatTime, useWorship } from '@/lib/place';
import { PlacePicker } from './PlacePicker';
import { RulingCite } from './SalahParts';

function EclipseCard({
  locale,
  e,
  tz,
  first,
}: {
  locale: Locale;
  e: LocalEclipse;
  tz: string;
  first: boolean;
}) {
  const t = translator(locale);
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: tz,
  }).format(e.peak);
  const time = (d: Date) => formatTime(d, tz, locale);
  const days = Math.max(0, Math.ceil((e.begin.getTime() - Date.now()) / 86_400_000));
  const pct = Math.max(1, Math.round(e.covered * 100));
  return (
    <section className={`eclipse${first ? ' eclipse--next' : ''}`} data-testid="eclipse">
      <div className="eclipse__disc" data-kind={e.kind} aria-hidden>
        <span style={{ ['--cover' as string]: `${pct}%` }} />
      </div>
      <div className="eclipse__body">
        <p className="eclipse__kind">
          {t(`ayat.kind.${e.kind}`)} ·{' '}
          {t(
            `ayat.type.${(['partial', 'annular', 'total'] as const).find((x) => x === e.type) ?? 'partial'}`,
          )}
        </p>
        <p className="eclipse__date">{date}</p>
        {first ? <p className="eclipse__in">{t('ayat.inDays', { n: days })}</p> : null}
        <p className="eclipse__cover hl-tabular">{t('ayat.covered', { pct })}</p>
        <ol className="eclipse__times hl-tabular">
          <li>
            <span>{t('ayat.begins')}</span>
            <time dateTime={e.begin.toISOString()}>{time(e.begin)}</time>
          </li>
          <li>
            <span>{t('ayat.peak')}</span>
            <time dateTime={e.peak.toISOString()}>{time(e.peak)}</time>
          </li>
          <li>
            <span>{t('ayat.ends')}</span>
            <time dateTime={e.end.toISOString()}>{time(e.end)}</time>
          </li>
        </ol>
      </div>
    </section>
  );
}

/**
 * Salat al-Ayat: the next eclipses seen from the reader's place (worked out on the device), when
 * the prayer is due, and how it is prayed, each point linked to the ruling it comes from.
 */
export function AyatView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings } = useWorship();
  const place = settings?.place;
  const list = useMemo(
    () => (place ? upcomingEclipses(place.lat, place.lng, new Date(), 4) : []),
    [place],
  );
  if (!settings) return <Skeleton lines={6} />;
  return (
    <div className="hl-stack ayat">
      {!place ? (
        <Card>
          <p style={{ marginTop: 0 }}>{t('prayer.setPlace')}</p>
          <PlacePicker locale={locale} />
        </Card>
      ) : (
        <section className="hl-stack" aria-label={t('ayat.upcoming', { place: place.name })}>
          <h2 className="ayat__h">{t('ayat.upcoming', { place: place.name })}</h2>
          {list.length ? (
            list.map((e, i) => (
              <EclipseCard
                key={e.peak.toISOString()}
                locale={locale}
                e={e}
                tz={place.tz}
                first={i === 0}
              />
            ))
          ) : (
            <p>{t('ayat.none')}</p>
          )}
          <p className="sheet-note">{t('ayat.calcNote')}</p>
        </section>
      )}

      <Card>
        <h2 className="ayat__h">{t('ayat.when')}</h2>
        <ul className="ayat__points">
          <li>
            {t('ayat.when1')} <RulingCite locale={locale} n={1470} />
          </li>
          <li>
            {t('ayat.when2')} <RulingCite locale={locale} n={1474} />
          </li>
          <li>
            {t('ayat.when3')} <RulingCite locale={locale} n={1478} />
          </li>
        </ul>
      </Card>

      <Card>
        <h2 className="ayat__h">{t('ayat.how')}</h2>
        <div className="ayat__diagram" aria-hidden>
          {[1, 2].map((r) => (
            <div key={r} className="ayat__rakah">
              <span className="ayat__rakah-label">{t('ayat.rakahN', { n: r })}</span>
              {[1, 2, 3, 4, 5].map((k) => (
                <i key={k} className="ayat__ruku">
                  {k + (r - 1) * 5}
                </i>
              ))}
              <b className="ayat__sajda" />
              <b className="ayat__sajda" />
            </div>
          ))}
        </div>
        <p className="sheet-note" style={{ marginTop: 4 }}>
          {t('ayat.legend')}
        </p>
        <ol className="ayat__steps">
          <li>{t('ayat.step1')}</li>
          <li>{t('ayat.step2')}</li>
          <li>{t('ayat.step3')}</li>
          <li>{t('ayat.step4')}</li>
        </ol>
        <RulingCite locale={locale} n={1486} />
        <h3 className="ayat__h3">{t('ayat.short2')}</h3>
        <p>{t('ayat.shortHow')}</p>
        <RulingCite locale={locale} n={1487} />
      </Card>
    </div>
  );
}
