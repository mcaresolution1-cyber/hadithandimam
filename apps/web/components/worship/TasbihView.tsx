'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { Button, Card } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';

/*
 * Tasbih counter. "Tasbih of Sayyida Zahra" follows the cited hadith (Al-Kafi: begin with 34
 * takbir, then 33 tahmid, then 33 tasbih); "Free count" counts to a chosen target.
 * The count is kept on this device, and each tap can vibrate.
 */
const ZAHRA = [
  { ar: 'اللّٰهُ أَكْبَر', tr: 'Allahu akbar', n: 34 },
  { ar: 'الْحَمْدُ لِلّٰه', tr: 'Al-hamdu lillah', n: 33 },
  { ar: 'سُبْحَانَ اللّٰه', tr: 'Subhan Allah', n: 33 },
] as const;
const TARGETS = ['33', '100', '1000'] as const;
const KEY = 'hl:tasbih';

type Mode = 'zahra' | 'free';
interface State {
  mode: Mode;
  count: number;
  target: (typeof TARGETS)[number];
  vibrate: boolean;
}

export function TasbihView({
  locale,
  source,
}: {
  locale: Locale;
  source: { href: string; label: string; text: string } | null;
}) {
  const t = translator(locale);
  const [s, setS] = useState<State>({ mode: 'zahra', count: 0, target: '33', vibrate: true });
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null;
      if (saved) setS(saved);
    } catch {
      /* ignore a damaged value */
    }
  }, []);
  const save = (next: State) => {
    setS(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };
  const total = s.mode === 'zahra' ? 100 : Number(s.target);
  const done = s.count >= total;
  // Which phrase of the Zahra tasbih, and the count inside it.
  let phase = 0;
  let inPhase = s.count;
  if (s.mode === 'zahra') {
    while (phase < ZAHRA.length - 1 && inPhase >= ZAHRA[phase]!.n) {
      inPhase -= ZAHRA[phase]!.n;
      phase++;
    }
  }
  const current = s.mode === 'zahra' ? ZAHRA[phase]! : null;
  const tap = () => {
    if (done) return;
    const count = s.count + 1;
    if (s.vibrate && 'vibrate' in navigator) {
      // A longer buzz at the end of each phrase and at the end.
      const boundary =
        count === total ||
        (s.mode === 'zahra' && (count === 34 || count === 67)) ||
        (s.mode === 'free' && count % 33 === 0);
      navigator.vibrate(boundary ? [60, 40, 60] : 15);
    }
    save({ ...s, count });
  };
  return (
    <div className="hl-stack">
      <Segmented<Mode>
        label={t('tasbih.title')}
        value={[s.mode]}
        onChange={([mode]) => save({ ...s, mode: mode!, count: 0 })}
        options={[
          { value: 'zahra', label: t('tasbih.zahra') },
          { value: 'free', label: t('tasbih.free') },
        ]}
      />
      <button
        type="button"
        className="tasbih-pad"
        onClick={tap}
        aria-label={`${t('tasbih.tap')}: ${t('tasbih.round', { n: s.count, total })}`}
        data-done={done ? '' : undefined}
      >
        {current ? (
          <>
            <span className="tasbih-pad__ar" lang="ar" dir="rtl">
              {current.ar}
            </span>
            <span className="tasbih-pad__tr">{current.tr}</span>
          </>
        ) : null}
        <span className="tasbih-pad__count" aria-live="polite" dir="ltr">
          {done
            ? t('tasbih.done')
            : current
              ? `${Math.min(inPhase, current.n)} / ${current.n}`
              : s.count}
        </span>
        <span className="tasbih-pad__total hl-muted">
          {t('tasbih.round', { n: s.count, total })}
        </span>
      </button>
      <div
        className="toolbar"
        style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}
      >
        <Button variant="secondary" onClick={() => save({ ...s, count: 0 })}>
          <RotateCcw size={18} strokeWidth={1.5} aria-hidden /> {t('tasbih.reset')}
        </Button>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={s.vibrate}
            onChange={(e) => save({ ...s, vibrate: e.target.checked })}
          />
          <span>{t('tasbih.vibrate')}</span>
        </label>
      </div>
      {s.mode === 'free' ? (
        <div>
          <p className="hl-muted" style={{ margin: '0 0 6px' }}>
            {t('tasbih.target')}
          </p>
          <Segmented<(typeof TARGETS)[number]>
            label={t('tasbih.target')}
            value={[s.target]}
            onChange={([target]) => save({ ...s, target: target!, count: 0 })}
            options={TARGETS.map((x) => ({ value: x, label: x }))}
          />
        </div>
      ) : source ? (
        <Card>
          <p className="hl-muted" style={{ marginTop: 0, fontSize: 13 }}>
            {t('tasbih.order')}
          </p>
          <blockquote className="tasbih-source">{source.text}</blockquote>
          <Link href={source.href}>
            {t('tasbih.source')}: <bdi>{source.label}</bdi>
          </Link>
        </Card>
      ) : null}
    </div>
  );
}
