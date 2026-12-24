'use client';

import { useEffect, useState } from 'react';
import { Bell, BellRing, ChevronLeft, ChevronRight } from 'lucide-react';
import { Skeleton } from '@hl/ui';
import { BottomSheet, Segmented } from '@hl/ui/client';
import {
  HIJRI_MONTHS,
  formatHijri,
  hijriMonthDays,
  occasionsOn,
  toHijri,
  translator,
  type Locale,
  type Occasion,
} from '@hl/shared';
import { useWorship } from '@/lib/place';

const OFFSETS = ['-1', '0', '1'] as const;

export function langOf(locale: Locale): 'en' | 'ur' | 'ar' {
  return locale === 'ur' || locale === 'ar' ? locale : 'en';
}

/** Mourning days get the muted crimson dot; births, Eids and blessed nights the gold one. */
const tone = (o: Occasion) => (o.kind === 'shahadat' ? 'mourning' : 'joy');

/** A Hijri month as a grid (with Gregorian dates), its occasions with reminders, and sighting. */
export function CalendarView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const lang = langOf(locale);
  const { settings, update } = useWorship();
  const [ym, setYm] = useState<{ year: number; month: number } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [sighting, setSighting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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
    setPicked(null);
    setYm(
      m < 1
        ? { year: ym.year - 1, month: 12 }
        : m > 12
          ? { year: ym.year + 1, month: 1 }
          : { ...ym, month: m },
    );
  };
  const numLocale = locale === 'en' ? 'en' : `${locale}-u-nu-arabext`;
  const greg = (d: Date, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, opts).format(d);
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2023, 0, 1 + i);
    return { key: i, narrow: greg(d, { weekday: 'narrow' }), long: greg(d, { weekday: 'long' }) };
  });
  const occ = days.flatMap((d, i) =>
    occasionsOn({ year: ym.year, month: ym.month, day: i + 1 }, days.length).map((o) => ({
      o,
      d,
      day: i + 1,
    })),
  );
  const bells = new Set(settings.occasionBells ?? []);
  const year = formatHijri({ ...ym, day: 1 }, lang)
    .split(' ')
    .at(-2);
  const monthName = `${HIJRI_MONTHS[lang][ym.month - 1]} ${year}`;
  const shown = picked ? occ.filter((x) => x.day === picked) : occ;

  const ring = async (id: string) => {
    setNotice(null);
    const on = !bells.has(id);
    if (on) {
      if (typeof Notification === 'undefined') return setNotice(t('prayer.notifUnsupported'));
      const perm =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      if (perm !== 'granted') return setNotice(t('prayer.notifDenied'));
    }
    const next = new Set(bells);
    if (on) next.add(id);
    else next.delete(id);
    update({ occasionBells: [...next] });
  };

  return (
    <div className="hl-stack cal-screen">
      <div className="cal-head">
        <button
          type="button"
          className="icon-btn"
          aria-label={t('cal.prev')}
          onClick={() => step(-1)}
        >
          <ChevronLeft size={18} aria-hidden className="hl-mirror" />
        </button>
        <div className="cal-head__title">
          <h2>{monthName}</h2>
          <p className="hl-tabular">
            {greg(days[0]!, { month: 'short', year: 'numeric' })} –{' '}
            {greg(days.at(-1)!, { month: 'short', year: 'numeric' })}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('cal.next')}
          onClick={() => step(1)}
        >
          <ChevronRight size={18} aria-hidden className="hl-mirror" />
        </button>
        <button
          type="button"
          className="pill-btn cal-offset hl-tabular"
          aria-label={`${t('cal.offset')}: ${offset > 0 ? '+' : ''}${offset}`}
          onClick={() => setSighting(true)}
        >
          <span dir="ltr">
            {offset > 0 ? '+' : offset < 0 ? '−' : '±'}
            {Math.abs(offset)}d
          </span>
        </button>
      </div>

      <div className="cal-grid" role="grid" aria-label={monthName}>
        {weekdays.map((w) => (
          <div key={w.key} className="cal-grid__wd" role="columnheader" aria-label={w.long}>
            {w.narrow}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`lead-${i}`} aria-hidden />
        ))}
        {days.map((d, i) => {
          const day = i + 1;
          const has = occasionsOn({ year: ym.year, month: ym.month, day }, days.length);
          const isToday = d.getTime() === todayKey;
          const label = [
            formatHijri({ ...ym, day }, lang),
            greg(d, { weekday: 'long', day: 'numeric', month: 'long' }),
            ...has.map((o) => o.name[lang]),
          ].join(', ');
          return (
            <div key={d.getTime()} role="gridcell" className="cal-cell">
              <button
                type="button"
                className="cal-day"
                data-today={isToday ? '' : undefined}
                aria-current={isToday ? 'date' : undefined}
                aria-pressed={picked === day}
                aria-label={label}
                onClick={() => {
                  const next = picked === day ? null : day;
                  setPicked(next);
                  if (next && has.length)
                    requestAnimationFrame(() =>
                      document
                        .getElementById('cal-occasions')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
                    );
                }}
              >
                <span className="cal-day__h">{day.toLocaleString(numLocale)}</span>
                <span className="cal-day__g">{d.getDate()}</span>
              </button>
              {has.length ? (
                <span className="cal-dot" data-tone={tone(has[0]!)} aria-hidden />
              ) : null}
            </div>
          );
        })}
      </div>

      {notice ? (
        <p role="alert" className="inline-pill">
          {notice}
        </p>
      ) : null}

      <section id="cal-occasions" aria-label={t('cal.occasions')}>
        <h2 className="group-title">
          {picked ? formatHijri({ ...ym, day: picked }, lang) : t('cal.occasions')}
        </h2>
        {shown.length ? (
          <ul className="hl-grouped">
            {shown.map(({ o, d, day }) => {
              const on = bells.has(o.id);
              return (
                <li key={o.id} className="occasion-row" data-kind={o.kind}>
                  <span className="occasion-row__day hl-tabular">
                    {day.toLocaleString(numLocale)}
                  </span>
                  <span className="cal-dot" data-tone={tone(o)} aria-hidden />
                  <span className="occasion-row__text">
                    <span lang={lang}>{o.name[lang]}</span>
                    <small>
                      {t(`cal.kind.${o.kind}`)} ·{' '}
                      {greg(d, { weekday: 'short', day: 'numeric', month: 'short' })}
                      {o.otherReports ? ` · ${t('cal.otherReports')}` : ''}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="icon-btn occasion-row__bell"
                    aria-pressed={on}
                    aria-label={t('cal.remind', { name: o.name[lang] })}
                    onClick={() => void ring(o.id)}
                  >
                    {on ? (
                      <BellRing size={17} strokeWidth={1.5} aria-hidden />
                    ) : (
                      <Bell size={17} strokeWidth={1.5} aria-hidden />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hl-muted cal-none">{t('cal.none')}</p>
        )}
        <p className="sheet-note">{t('cal.source')}</p>
      </section>

      <BottomSheet open={sighting} onClose={() => setSighting(false)} title={t('cal.offset')}>
        <h2 className="hl-sheet__title">{t('cal.offset')}</h2>
        <div style={{ display: 'grid' }}>
          <Segmented<(typeof OFFSETS)[number]>
            label={t('cal.offset')}
            value={[String(offset) as (typeof OFFSETS)[number]]}
            onChange={([v]) => {
              update({ hijriOffset: Number(v) });
              setYm(null);
              setPicked(null);
            }}
            options={OFFSETS.map((o) => ({
              value: o,
              label:
                o === '0' ? t('cal.standard') : o === '1' ? t('cal.plusDay') : t('cal.minusDay'),
            }))}
          />
        </div>
        <p className="sheet-note">{t('cal.offsetNote')}</p>
      </BottomSheet>
    </div>
  );
}
