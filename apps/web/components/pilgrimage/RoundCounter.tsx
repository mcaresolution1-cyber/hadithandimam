'use client';

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { translator, type Locale } from '@hl/shared';
import { ROUNDS, sayLap } from '@/lib/hajj';

/**
 * Seven rounds of tawaf or laps of saʿy, counted with one large button. For saʿy each lap
 * shows its direction (Safa to Marwah, then back), so the seventh is seen to end at Marwah.
 */
export function RoundCounter({ locale, kind }: { locale: Locale; kind: 'tawaf' | 'say' }) {
  const t = translator(locale);
  const [n, setN] = useState(0);
  const done = n >= ROUNDS;
  const lap = sayLap(Math.min(n + 1, ROUNDS));
  return (
    <div className="round-counter" data-testid={`counter-${kind}`}>
      <ol className="round-counter__dots" aria-hidden>
        {Array.from({ length: ROUNDS }, (_, i) => (
          <li key={i} data-on={i < n || undefined} />
        ))}
      </ol>
      <button
        type="button"
        className="round-counter__tap"
        disabled={done}
        onClick={() => {
          setN((v) => Math.min(ROUNDS, v + 1));
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(15);
        }}
        aria-label={t(kind === 'tawaf' ? 'pilgrim.roundDone' : 'pilgrim.lapDone')}
      >
        <span className="round-counter__n hl-tabular" aria-live="polite">
          {t('pilgrim.ofSeven', { n })}
        </span>
        <span className="round-counter__hint">
          {done
            ? t(kind === 'tawaf' ? 'pilgrim.tawafDone' : 'pilgrim.sayDone')
            : kind === 'tawaf'
              ? t('pilgrim.tawafHint')
              : t('pilgrim.sayHint', {
                  from: t(`pilgrim.${lap.from}`),
                  to: t(`pilgrim.${lap.to}`),
                })}
        </span>
      </button>
      <button
        type="button"
        className="round-counter__reset"
        onClick={() => setN((v) => Math.max(0, v - 1))}
        disabled={n === 0}
      >
        {t('pilgrim.undo')}
      </button>
      <button
        type="button"
        className="round-counter__reset"
        onClick={() => setN(0)}
        disabled={n === 0}
      >
        <RotateCcw size={14} aria-hidden /> {t('pilgrim.reset')}
      </button>
    </div>
  );
}
