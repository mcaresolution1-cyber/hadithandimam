'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Card, Skeleton } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import {
  HIJRI_MONTHS,
  formatHijri,
  hijriMonthDays,
  occasionsOn,
  toHijri,
  translator,
  type Locale,
} from '@hl/shared';
import { useWorship } from '@/lib/place';
import { AlertsToggle } from './Alerts';

const OFFSETS = ['-2', '-1', '0', '1', '2'] as const;

export function langOf(locale: Locale): 'en' | 'ur' | 'ar' {
  return locale === 'ur' || locale === 'ar' ? locale : 'en';
}

/** A Hijri month as a grid (with Gregorian dates), its occasions, and the sighting offset. */
export function CalendarView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const lang = langOf(locale);
  const { settings, update } = useWorship();
  const [ym, setYm] = useState<{ year: number; month: number } | null>(null);
  const offset = settings?.hijriOffset ?? 0;
  useEffect(() => {
    if (!settings) return;
    const h = toHijri(new Date(), settings.hijriOffset);
    setYm((v) => v ?? { year: h.year, month: h.month });
  }, [settings]);
  if (!settings || !ym) return <Skeleton lines={8} />;
  const days = hijriMonthDays(ym.year, ym.month, offset);
  const today = new Date();
  const todayKey = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const lead = days[0]!.getDay(); // Sunday-first grid
  const step = (d: number) => {
    const m = ym.month + d;
    setYm(
      m < 1
        ? { year: ym.year - 1, month: 12 }
        : m > 12
          ? { year: ym.year + 1, month: 1 }
          : { ...ym, month: m },
    );
  };
  const greg = (d: Date, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, opts).format(d);
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    greg(new Date(2023, 0, 1 + i), { weekday: 'short' }),
  );
  const occ = days.flatMap((d, i) =>
    occasionsOn({ year: ym.year, month: ym.month, day: i + 1 }, days.length).map((o) => ({
      o,
      d,
      day: i + 1,
    })),
  );
  return (
    <div className="hl-stack">
      <Card>
        <div className="cal-head">
          <Button variant="ghost" size="sm" aria-label={t('cal.prev')} onClick={() => step(-1)}>
            <ChevronLeft size={20} aria-hidden className="hl-mirror" />
          </Button>
          <div style={{ textAlign: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>
              {HIJRI_MONTHS[lang][ym.month - 1]}{' '}
              {formatHijri({ ...ym, day: 1 }, lang)
                .split(' ')
                .at(-2)}
            </h2>
            <p className="hl-muted" style={{ margin: 0, fontSize: 13 }}>
              {greg(days[0]!, { day: 'numeric', month: 'short' })} –{' '}
              {greg(days.at(-1)!, { day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
              {t('cal.days', { n: days.length })}
            </p>
          </div>
          <Button variant="ghost" size="sm" aria-label={t('cal.next')} onClick={() => step(1)}>
            <ChevronRight size={20} aria-hidden className="hl-mirror" />
          </Button>
        </div>
        <div className="cal-grid" role="grid" aria-label={HIJRI_MONTHS[lang][ym.month - 1]}>
          {weekdays.map((w) => (
            <div key={w} className="cal-grid__wd" role="columnheader">
              {w}
            </div>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <div key={`lead-${i}`} aria-hidden />
          ))}
          {days.map((d, i) => {
            const has = occasionsOn({ year: ym.year, month: ym.month, day: i + 1 }, days.length);
            const isToday = d.getTime() === todayKey;
            return (
              <div
                key={d.getTime()}
                role="gridcell"
                className="cal-day"
                data-today={isToday ? '' : undefined}
                data-kind={has[0]?.kind}
                aria-current={isToday ? 'date' : undefined}
                title={has.map((o) => o.name[lang]).join(' · ') || undefined}
              >
                <span className="cal-day__h">
                  {(i + 1).toLocaleString(locale === 'en' ? 'en' : `${locale}-u-nu-arabext`)}
                </span>
                <span className="cal-day__g">{d.getDate()}</span>
              </div>
            );
          })}
        </div>
      </Card>
      <Card>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>{t('cal.occasions')}</h2>
        {occ.length ? (
          <ul className="hl-list">
            {occ.map(({ o, d, day }) => (
              <li key={o.id} className="occasion-row" data-kind={o.kind}>
                <span className="occasion-row__day">
                  {formatHijri({ year: ym.year, month: ym.month, day }, lang).split(' ')[0]}
                </span>
                <span>
                  <span lang={lang}>{o.name[lang]}</span>
                  <span className="hl-muted" style={{ display: 'block', fontSize: 13 }}>
                    {t(`cal.kind.${o.kind}`)} ·{' '}
                    {greg(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                    {o.otherReports ? ` · ${t('cal.otherReports')}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hl-muted">—</p>
        )}
        <p className="hl-muted" style={{ marginBottom: 0, fontSize: 13 }}>
          {t('cal.source')}
        </p>
      </Card>
      <Card>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>{t('cal.offset')}</h2>
        <Segmented<(typeof OFFSETS)[number]>
          label={t('cal.offset')}
          value={[String(offset) as (typeof OFFSETS)[number]]}
          onChange={([v]) => {
            update({ hijriOffset: Number(v) });
            setYm(null);
          }}
          options={OFFSETS.map((o) => ({
            value: o,
            label: Number(o) > 0 ? `+${o}` : o.replace('-', '−'),
          }))}
        />
        <p className="hl-muted" style={{ fontSize: 13 }}>
          {t('cal.offsetNote')}
        </p>
        <AlertsToggle locale={locale} kind="occasion" />
      </Card>
    </div>
  );
}
