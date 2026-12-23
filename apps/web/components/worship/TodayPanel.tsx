'use client';

import Link from 'next/link';
import { CalendarDays, Clock, Compass, MapPin, Moon, Sparkles } from 'lucide-react';
import { Skeleton } from '@hl/ui';
import {
  HIJRI_MONTHS,
  formatHijri,
  occasionsOn,
  toHijri,
  translator,
  upcomingOccasions,
  type Locale,
} from '@hl/shared';
import { formatTime, useWorship } from '@/lib/place';
import { nextPrayer } from '@/lib/prayer';
import type { AmaalLink } from '@/lib/amaal';
import { untilText, useNow } from './PrayerTimesView';
import { langOf } from './CalendarView';
import { StreakCard } from './StreakCard';

/**
 * The top of the Today tab: greeting with the Hijri and Gregorian date, the next prayer, today's
 * or the coming occasions, this month's amaal, and tiles for the daily tools. Everything here is
 * worked out on the device from its date and the saved place.
 */
export function TodayPanel({
  locale,
  amaal,
}: {
  locale: Locale;
  amaal: { byMonth: Record<number, AmaalLink[]>; everyMonth: AmaalLink | null };
}) {
  const t = translator(locale);
  const lang = langOf(locale);
  const { settings } = useWorship();
  const now = useNow();
  const base = `/${locale}`;
  const tiles = [
    { href: `${base}/prayer`, icon: Clock, label: t('prayer.short') },
    { href: `${base}/qibla`, icon: Compass, label: t('qibla.title') },
    { href: `${base}/calendar`, icon: CalendarDays, label: t('cal.short') },
    { href: `${base}/tasbih`, icon: Sparkles, label: t('tasbih.title') },
  ];
  if (!settings || !now)
    return (
      <div className="today" aria-busy="true">
        <Skeleton lines={3} />
      </div>
    );
  const h = toHijri(now, settings.hijriOffset);
  const hour = now.getHours();
  const greeting =
    hour < 4
      ? t('today.salam')
      : hour < 12
        ? t('today.morning')
        : hour < 17
          ? t('today.afternoon')
          : t('today.evening');
  const monthLen = (() => {
    // The month has 30 days if day 30 still falls in it.
    const d30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (30 - h.day));
    return toHijri(d30, settings.hijriOffset).month === h.month ? 30 : 29;
  })();
  const todays = occasionsOn(h, monthLen);
  const coming = upcomingOccasions(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
    settings.hijriOffset,
    2,
    toHijri,
  );
  const dayMs = 86400_000;
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const place = settings.place;
  const next = place ? nextPrayer(now, place.lat, place.lng, settings.method) : null;
  const monthAmaal = amaal.byMonth[h.month]?.[0];
  return (
    <div className="today">
      <header className="today__greet">
        <p className="today__hello">{greeting}</p>
        <h1 className="today__hijri">{formatHijri(h, lang)}</h1>
        <p className="hl-muted today__greg">
          {new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }).format(now)}
        </p>
      </header>

      <div className="today__cards">
        <Link href={`${base}/prayer`} className="today-card today-card--prayer">
          <Clock size={20} strokeWidth={1.5} aria-hidden />
          {next && place ? (
            <span>
              <strong>
                {t(`prayer.${next.prayer}`)} · {formatTime(next.at, place.tz, locale)}
              </strong>
              <span className="hl-muted">
                {untilText(locale, next.at.getTime() - now.getTime())} · {place.name}
              </span>
            </span>
          ) : (
            <span>
              <strong>{t('prayer.title')}</strong>
              <span className="hl-muted">
                <MapPin size={12} aria-hidden /> {t('prayer.setPlace')}
              </span>
            </span>
          )}
        </Link>

        {todays.length ? (
          <Link
            href={`${base}/calendar`}
            className="today-card today-card--occasion"
            data-kind={todays[0]!.kind}
          >
            <Moon size={20} strokeWidth={1.5} aria-hidden />
            <span>
              <strong lang={lang}>{todays.map((o) => o.name[lang]).join(' · ')}</strong>
              <span className="hl-muted">{t('today.occasionToday')}</span>
            </span>
          </Link>
        ) : null}

        {monthAmaal ? (
          <Link href={`${base}/amaal#month-${h.month}`} className="today-card">
            <Sparkles size={20} strokeWidth={1.5} aria-hidden />
            <span>
              <strong>{t('amaal.month', { month: HIJRI_MONTHS[lang][h.month - 1]! })}</strong>
              <span className="hl-muted" lang="ar" dir="rtl">
                {monthAmaal.title}
              </span>
            </span>
          </Link>
        ) : null}
      </div>

      <StreakCard locale={locale} />

      <nav className="today__tiles" aria-label={t('today.tools')}>
        {tiles.map(({ href, icon: Icon, label }) => (
          <Link key={href} href={href} className="today-tile">
            <Icon size={24} strokeWidth={1.5} aria-hidden />
            <span>{label}</span>
          </Link>
        ))}
      </nav>

      {coming.length ? (
        <section className="today__upcoming" aria-labelledby="upcoming">
          <h2 id="upcoming">{t('today.upcoming')}</h2>
          <ul className="hl-list">
            {coming.map((u) => {
              const days = Math.round((u.date.getTime() - today0) / dayMs);
              return (
                <li key={u.occasion.id} className="occasion-row" data-kind={u.occasion.kind}>
                  <span lang={lang}>{u.occasion.name[lang]}</span>
                  <span className="hl-muted">
                    {days === 1 ? t('today.tomorrow') : t('today.inDays', { n: days })}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
