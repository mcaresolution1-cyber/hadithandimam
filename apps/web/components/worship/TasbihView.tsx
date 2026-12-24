'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { Card } from '@hl/ui';
import { Segmented, Toggle } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';

/*
 * Tasbih counter. "Tasbih of Sayyida Zahra" follows the cited hadith (Al-Kafi: begin with 34
 * takbir, then 33 tahmid, then 33 tasbih); "Free" counts without end (the ring turns every 33);
 * "Target" counts to a chosen number. The count is kept on this device; each tap can vibrate.
 */
const ZAHRA = [
  { ar: 'اللّٰهُ أَكْبَر', tr: 'Allahu akbar', n: 34 },
  { ar: 'الْحَمْدُ لِلّٰه', tr: 'Al-hamdu lillah', n: 33 },
  { ar: 'سُبْحَانَ اللّٰه', tr: 'Subhan Allah', n: 33 },
] as const;
const TARGETS = ['33', '100', '1000'] as const;
const KEY = 'hl:tasbih';

type Mode = 'zahra' | 'free' | 'custom';
interface State {
  mode: Mode;
  count: number;
  target: (typeof TARGETS)[number];
  vibrate: boolean;
}

/** Older saves had a "free" mode with a target; that is now the Target mode. */
function migrate(saved: State & { mode: string }): State {
  if (saved.mode === 'free' && saved.target && !('v2' in saved))
    return { ...saved, mode: 'custom' };
  return saved as State;
}

/** Two rings: the outer for the whole round, the inner for the current phrase. */
function Ring({ outer, inner, pulse }: { outer: number; inner: number | null; pulse: number }) {
  const R1 = 108;
  const R2 = 94;
  const c1 = 2 * Math.PI * R1;
  const c2 = 2 * Math.PI * R2;
  // The bead: a small dot at the head of the outer ring.
  const a = (outer * 360 - 90) * (Math.PI / 180);
  return (
    <svg viewBox="0 0 240 240" className="tasbih-ring" aria-hidden>
      <circle cx="120" cy="120" r={R1} className="tasbih-ring__track" />
      <circle
        cx="120"
        cy="120"
        r={R1}
        className="tasbih-ring__fill"
        strokeDasharray={c1}
        strokeDashoffset={c1 * (1 - outer)}
      />
      {inner != null ? (
        <>
          <circle cx="120" cy="120" r={R2} className="tasbih-ring__track is-inner" />
          <circle
            cx="120"
            cy="120"
            r={R2}
            className="tasbih-ring__fill is-inner"
            strokeDasharray={c2}
            strokeDashoffset={c2 * (1 - inner)}
          />
        </>
      ) : null}
      <circle
        key={pulse}
        cx={120 + R1 * Math.cos(a)}
        cy={120 + R1 * Math.sin(a)}
        r="6"
        className="tasbih-ring__bead"
      />
    </svg>
  );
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
      if (saved) setS(migrate(saved));
    } catch {
      /* ignore a damaged value */
    }
  }, []);
  const save = (next: State) => {
    setS(next);
    localStorage.setItem(KEY, JSON.stringify({ ...next, v2: true }));
  };
  const total = s.mode === 'zahra' ? 100 : s.mode === 'custom' ? Number(s.target) : Infinity;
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
  const outer =
    s.mode === 'free' ? (s.count % 33) / 33 || (s.count ? 1 : 0) : Math.min(1, s.count / total);
  const inner = current ? Math.min(1, inPhase / current.n) : null;
  const tap = () => {
    if (done) return;
    const count = s.count + 1;
    if (s.vibrate && 'vibrate' in navigator) {
      // A longer buzz at the end of each phrase, every 33, and at the end.
      const boundary =
        count === total ||
        (s.mode === 'zahra' && (count === 34 || count === 67)) ||
        (s.mode !== 'zahra' && count % 33 === 0);
      navigator.vibrate(boundary ? [60, 40, 60] : 15);
    }
    save({ ...s, count });
  };
  const round =
    s.mode === 'free' ? String(s.count) : t('tasbih.round', { n: s.count, total: total });
  return (
    <div className="hl-stack tasbih-screen">
      <div style={{ display: 'grid' }}>
        <Segmented<Mode>
          label={t('tasbih.title')}
          value={[s.mode]}
          onChange={([mode]) => save({ ...s, mode: mode!, count: 0 })}
          options={[
            { value: 'zahra', label: t('tasbih.zahraShort') },
            { value: 'free', label: t('tasbih.freeShort') },
            { value: 'custom', label: t('tasbih.target') },
          ]}
        />
      </div>
      <button
        type="button"
        className="tasbih-pad"
        onClick={tap}
        aria-label={`${t('tasbih.tap')}: ${round}`}
        data-done={done ? '' : undefined}
      >
        <Ring outer={outer} inner={inner} pulse={s.count} />
        <span className="tasbih-pad__center">
          {current ? (
            <>
              <span className="tasbih-pad__ar" lang="ar" dir="rtl">
                {current.ar}
              </span>
              <span className="tasbih-pad__tr">{current.tr}</span>
            </>
          ) : null}
          <span className="tasbih-pad__count hl-tabular" aria-live="polite" dir="ltr">
            {done ? t('tasbih.done') : current ? Math.min(inPhase, current.n) : s.count}
          </span>
          {current && !done ? (
            <span className="tasbih-pad__of hl-tabular" dir="ltr">
              / {current.n}
            </span>
          ) : null}
        </span>
        <span className="tasbih-pad__total hl-muted hl-tabular">{round}</span>
      </button>
      <ul className="hl-grouped">
        {s.mode === 'custom' ? (
          <li className="tasbih-row">
            <span>{t('tasbih.target')}</span>
            <Segmented<(typeof TARGETS)[number]>
              label={t('tasbih.target')}
              value={[s.target]}
              onChange={([target]) => save({ ...s, target: target!, count: 0 })}
              options={TARGETS.map((x) => ({ value: x, label: x }))}
            />
          </li>
        ) : null}
        <li className="tasbih-row">
          <span>{t('tasbih.vibrate')}</span>
          <Toggle
            checked={s.vibrate}
            label={t('tasbih.vibrate')}
            onChange={(vibrate) => save({ ...s, vibrate })}
          />
        </li>
        <li>
          <button
            type="button"
            className="hl-grouped__row tasbih-reset"
            onClick={() => save({ ...s, count: 0 })}
          >
            <RotateCcw size={18} strokeWidth={1.5} aria-hidden />
            <span className="hl-grouped__main">{t('tasbih.reset')}</span>
          </button>
        </li>
      </ul>
      {s.mode === 'zahra' && source ? (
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
