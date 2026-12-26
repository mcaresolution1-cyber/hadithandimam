'use client';

import Link from 'next/link';
import { Check, ChevronRight, ExternalLink } from 'lucide-react';
import { UiLink } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { useWorship } from '@/lib/place';
import {
  FARD,
  lastDays,
  togglePrayed,
  totalQadha,
  useSalah,
  type Fard,
  type Travel,
} from '@/lib/salah';

/** The published source the prayer rulings are taken from. */
export const SISTANI = 'https://www.sistani.org/english/book/48';
export const RULING_PAGE: Record<number, string> = {
  717: `${SISTANI}/2209/`,
  723: `${SISTANI}/2212/`,
  726: `${SISTANI}/2212/`,
  728: `${SISTANI}/2213/`,
  1258: `${SISTANI}/2264/`,
  1470: `${SISTANI}/2273/`,
  1474: `${SISTANI}/2273/`,
  1478: `${SISTANI}/2273/`,
  1486: `${SISTANI}/2274/`,
  1487: `${SISTANI}/2274/`,
};

/** "Sistani, Islamic Laws, ruling 717" as a link to the ruling on sistani.org. */
export function RulingCite({ locale, n }: { locale: Locale; n: number | number[] }) {
  const t = translator(locale);
  const list = Array.isArray(n) ? n : [n];
  return (
    <UiLink className="ruling-cite" href={RULING_PAGE[list[0]!]!} target="_blank" rel="noreferrer">
      {t('salah.source', { n: list.join(', ') })}
      <ExternalLink size={12} strokeWidth={1.6} aria-hidden />
    </UiLink>
  );
}

/** A round tick for one prayer: pressed when marked as prayed. */
export function PrayedTick({
  locale,
  prayer,
  day,
  disabled,
}: {
  locale: Locale;
  prayer: Fard;
  day: string;
  disabled?: boolean;
}) {
  const t = translator(locale);
  const { salah, change } = useSalah();
  const on = !!salah?.days[day]?.includes(prayer);
  const name = t(`prayer.${prayer}`);
  return (
    <button
      type="button"
      className="prayed-tick"
      aria-pressed={on}
      disabled={disabled && !on}
      aria-label={t(on ? 'salah.unmark' : 'salah.mark', { prayer: name })}
      title={disabled && !on ? t('salah.notYet') : undefined}
      onClick={() => change((s) => togglePrayed(s, day, prayer))}
      data-testid={`prayed-${prayer}`}
    >
      <Check size={15} strokeWidth={2.4} aria-hidden />
    </button>
  );
}

/** At home (tamam) or travelling (qasr): four-rak'ah prayers become two (ruling 1258). */
export function TravelSwitch({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { salah, change } = useSalah();
  const value: Travel = salah?.travel ?? 'tamam';
  return (
    <div className="travel-switch">
      <Segmented<Travel>
        label={t('salah.travel')}
        options={[
          { value: 'tamam', label: t('salah.tamam') },
          { value: 'qasr', label: t('salah.qasr') },
        ]}
        value={[value]}
        onChange={(v) => {
          const next = v[v.length - 1] ?? 'tamam';
          change((s) => ({ ...s, travel: next }));
        }}
      />
      <p className="travel-switch__note">
        {t(value === 'qasr' ? 'salah.qasrNote' : 'salah.tamamNote')}{' '}
        <RulingCite locale={locale} n={1258} />
      </p>
    </div>
  );
}

/** Seven days of the five prayers, as dots; today on the end. */
export function WeekDots({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { salah } = useSalah();
  if (!salah) return null;
  const days = lastDays(salah, 7);
  const fmt = new Intl.DateTimeFormat(locale, { weekday: locale === 'en' ? 'narrow' : 'short' });
  const full = days.filter((d) => d.done.length === 5).length;
  return (
    <section className="week-dots" aria-label={t('salah.week')}>
      <header>
        <h2>{t('salah.week')}</h2>
        <span className="hl-tabular">{t('salah.weekFull', { n: full })}</span>
      </header>
      <ol>
        {days.map((d) => {
          const [y, m, dd] = d.day.split('-').map(Number);
          return (
            <li
              key={d.day}
              aria-label={t('salah.dayDone', { day: d.day, n: d.done.length })}
              data-full={d.done.length === 5 || undefined}
            >
              <span className="week-dots__day">{fmt.format(new Date(y!, m! - 1, dd!))}</span>
              <span className="week-dots__col" aria-hidden>
                {FARD.map((p) => (
                  <i key={p} data-on={d.done.includes(p) || undefined} />
                ))}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Links from the prayer screen to the qadha tracker and Salat al-Ayat. */
export function SalahLinks({
  locale,
  nextEclipse,
}: {
  locale: Locale;
  nextEclipse?: string | null;
}) {
  const t = translator(locale);
  const { salah } = useSalah();
  const owed = salah ? totalQadha(salah.qadha) : 0;
  return (
    <ul className="hl-grouped salah-links">
      <li>
        <Link className="hl-grouped__row" href={`/${locale}/qadha`} data-testid="qadha-link">
          <span className="hl-grouped__main">
            <span>{t('qadha.title')}</span>
            <small>{owed ? t('qadha.owed', { n: owed }) : t('qadha.linkNote')}</small>
          </span>
          <ChevronRight size={16} aria-hidden className="hl-flip" />
        </Link>
      </li>
      <li>
        <Link className="hl-grouped__row" href={`/${locale}/ayat`} data-testid="ayat-link">
          <span className="hl-grouped__main">
            <span>{t('ayat.title')}</span>
            <small>{nextEclipse ?? t('ayat.linkNote')}</small>
          </span>
          <ChevronRight size={16} aria-hidden className="hl-flip" />
        </Link>
      </li>
    </ul>
  );
}

/** 24-hour or 12-hour clock for prayer times. */
export function ClockSetting({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { settings, update } = useWorship();
  return (
    <div className="hl-stack" style={{ gap: 8 }}>
      <Segmented<'24' | '12'>
        label={t('settings.clock')}
        options={[
          { value: '24', label: t('settings.clock24') },
          { value: '12', label: t('settings.clock12') },
        ]}
        value={[settings?.clock ?? '24']}
        onChange={(v) => update({ clock: v[v.length - 1] ?? '24' })}
      />
    </div>
  );
}
