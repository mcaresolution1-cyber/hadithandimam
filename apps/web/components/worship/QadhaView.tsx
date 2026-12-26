'use client';

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button, Card, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import {
  FARD,
  QADHA_KINDS,
  changeQadha,
  estimateQadha,
  totalQadha,
  useSalah,
  type QadhaKind,
} from '@/lib/salah';
import { dayKey } from '@/lib/streak';
import { RulingCite } from './SalahParts';

/**
 * Prayers to make up: a count for each, lowered by one each time one is prayed (which also counts
 * towards today's progress), raised for one missed, and set in one go from an estimate.
 */
export function QadhaView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { salah, change } = useSalah();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(dayKey());
  const [excused, setExcused] = useState('0');
  const [added, setAdded] = useState<number | null>(null);
  if (!salah) return <Skeleton lines={6} />;
  const total = totalQadha(salah.qadha);
  const today = dayKey();
  const doneToday = salah.madeUp[today] ?? 0;
  const doneAll = Object.values(salah.madeUp).reduce((a, b) => a + b, 0);
  const estimate = from ? estimateQadha(from, to, Number(excused) || 0) : 0;

  const name = (k: QadhaKind) => (k === 'ayat' ? t('ayat.short') : t(`prayer.${k}`));

  return (
    <div className="hl-stack qadha">
      <section className="qadha-hero" aria-live="polite">
        <p className="qadha-hero__n hl-tabular" data-testid="qadha-total">
          {total.toLocaleString(locale)}
        </p>
        <p className="qadha-hero__label">{t('qadha.remaining')}</p>
        <p className="qadha-hero__progress hl-tabular">
          {t('qadha.progress', { today: doneToday, all: doneAll })}
        </p>
      </section>

      <ul className="hl-grouped qadha-list" aria-label={t('qadha.title')}>
        {QADHA_KINDS.map((k) => (
          <li key={k} className="qadha-row" data-testid={`qadha-${k}`}>
            <span className="qadha-row__name">{name(k)}</span>
            <button
              type="button"
              className="qadha-row__btn"
              aria-label={t('qadha.missed', { prayer: name(k) })}
              onClick={() => change((s) => changeQadha(s, k, 1))}
            >
              <Plus size={16} aria-hidden />
            </button>
            <span className="qadha-row__n hl-tabular">{salah.qadha[k]}</span>
            <button
              type="button"
              className="qadha-row__btn qadha-row__btn--done"
              aria-label={t('qadha.prayed', { prayer: name(k) })}
              disabled={salah.qadha[k] === 0}
              onClick={() => change((s) => changeQadha(s, k, -1, { made: true, today }))}
            >
              <Minus size={16} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="sheet-note">{t('qadha.howTo')}</p>

      <Card>
        <h2 className="qadha-calc__title">{t('qadha.calc')}</h2>
        <p className="sheet-note" style={{ marginTop: 0 }}>
          {t('qadha.calcNote')}
        </p>
        <div className="qadha-calc">
          <label>
            <span>{t('qadha.from')}</span>
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            <span>{t('qadha.to')}</span>
            <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            <span>{t('qadha.excused')}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={excused}
              onChange={(e) => setExcused(e.target.value)}
            />
          </label>
        </div>
        <p className="qadha-calc__result hl-tabular" data-testid="qadha-estimate">
          {from ? t('qadha.estimate', { days: estimate, n: estimate * 5 }) : t('qadha.pickFrom')}
        </p>
        <Button
          variant="secondary"
          disabled={!estimate}
          onClick={() => {
            change((s) => {
              let next = s;
              for (const k of FARD) next = changeQadha(next, k, estimate);
              return next;
            });
            setAdded(estimate * 5);
          }}
        >
          {t('qadha.add')}
        </Button>
        {added ? (
          <p role="status" className="inline-pill">
            {t('qadha.added', { n: added })}
          </p>
        ) : null}
      </Card>
      <p className="sheet-note">
        {t('qadha.ayatNote')} <RulingCite locale={locale} n={1478} />
      </p>
    </div>
  );
}
