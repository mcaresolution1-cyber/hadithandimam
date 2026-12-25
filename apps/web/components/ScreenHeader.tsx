'use client';

import type { ReactNode } from 'react';
import { useScrolledPast } from '@hl/ui/client';

/**
 * iOS-style screen title: a compact 28px title with its actions; once it scrolls away a slim
 * frosted bar keeps a small centred title and the same actions at the top. No intro text: the
 * screen's content starts right below.
 */
export function ScreenHeader({
  title,
  sub,
  actions,
}: {
  title: ReactNode;
  /** One short line under the title (a date, a place). */
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  const past = useScrolledPast(56);
  return (
    <>
      <div className={past ? 'screen-bar is-on' : 'screen-bar'} aria-hidden={!past}>
        <span className="screen-bar__title">{title}</span>
      </div>
      <header className="screen-head">
        <div className="screen-head__text">
          <h1>{title}</h1>
          {sub ? <p className="screen-head__sub">{sub}</p> : null}
        </div>
        {actions ? <div className="screen-head__actions">{actions}</div> : null}
      </header>
    </>
  );
}
