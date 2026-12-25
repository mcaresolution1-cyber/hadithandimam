'use client';

import { Flame } from 'lucide-react';
import { Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { GOALS, setGoal, useStreak } from '@/lib/streak';

/** Today's reading against the daily goal, the streak, and the last seven days. */
export function StreakCard({ locale, editable = false }: { locale: Locale; editable?: boolean }) {
  const t = translator(locale);
  const s = useStreak();
  if (!s) return null;
  const pct = Math.min(1, s.today / s.goal);
  return (
    <section className="streak-card" aria-label={t('streak.title')}>
      <div className="streak-card__row">
        <span className="streak-card__flame" data-on={s.streak > 0 ? '' : undefined}>
          <Flame size={22} strokeWidth={1.5} aria-hidden />
          <strong>{s.streak}</strong>
        </span>
        <span className="streak-card__text">
          <strong>{t('streak.days', { n: s.streak })}</strong>
          <span className="hl-muted">
            {s.today >= s.goal
              ? t('streak.goalMet')
              : t('streak.today', { n: s.today, goal: s.goal })}
          </span>
        </span>
        <span className="streak-card__week" aria-hidden>
          {s.week.map((on, i) => (
            <span key={i} data-on={on ? '' : undefined} />
          ))}
        </span>
      </div>
      <div
        className="streak-card__bar"
        role="progressbar"
        aria-label={t('streak.goal')}
        aria-valuemin={0}
        aria-valuemax={s.goal}
        aria-valuenow={Math.min(s.today, s.goal)}
      >
        <span style={{ inlineSize: `${pct * 100}%` }} />
      </div>
      {editable ? (
        <div style={{ marginTop: 12 }}>
          <p className="hl-muted" style={{ margin: '0 0 6px', fontSize: 14 }}>
            {t('streak.goal')}
          </p>
          <Segmented
            label={t('streak.goal')}
            value={[String(s.goal)]}
            onChange={([g]) => setGoal(Number(g))}
            options={GOALS.map((g) => ({ value: String(g), label: String(g) }))}
          />
        </div>
      ) : null}
    </section>
  );
}
