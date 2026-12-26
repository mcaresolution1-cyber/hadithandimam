'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { translator, type Locale } from '@hl/shared';

const GROUPS = {
  today: [
    { path: '/prayer', key: 'prayer.short' },
    { path: '/qibla', key: 'qibla.title' },
    { path: '/calendar', key: 'cal.short' },
    { path: '/tasbih', key: 'tasbih.title' },
  ],
  worship: [
    { path: '/quran', key: 'nav.quran' },
    { path: '/duas', key: 'duas.title' },
    { path: '/amaal', key: 'nav.amaal' },
    { path: '/pilgrimage', key: 'pilgrim.short' },
  ],
  search: [
    { path: '/search', key: 'nav.search' },
    { path: '/ask', key: 'nav.ask' },
    { path: '/dictionary', key: 'nav.dictionary' },
  ],
} as const;

/**
 * The segmented switch at the top of a tab that holds more than one screen: Today's tools (Prayer,
 * Qibla, Calendar, Tasbih), Worship (Quran, Duas & Ziyarat, Amaal) and Search (Search, Ask,
 * Dictionary). Client-side links, so switching
 * keeps the shell and the player.
 */
export function SectionTabs({ locale, group }: { locale: Locale; group: keyof typeof GROUPS }) {
  const t = translator(locale);
  const path = usePathname() ?? '';
  const base = `/${locale}`;
  const items = GROUPS[group];
  const index = items.findIndex(
    (g) => path === `${base}${g.path}` || path.startsWith(`${base}${g.path}/`),
  );
  return (
    <nav
      className="section-tabs"
      data-many={items.length > 3 || undefined}
      aria-label={t('nav.sections')}
      style={{ ['--n' as string]: items.length, ['--i' as string]: index }}
    >
      {index >= 0 ? <span className="section-tabs__thumb" aria-hidden /> : null}
      {items.map((g) => {
        const href = `${base}${g.path}`;
        const current = path === href || path.startsWith(`${href}/`);
        return (
          <Link
            key={g.path}
            href={href}
            prefetch
            className="section-tabs__item"
            aria-current={current ? 'page' : undefined}
          >
            {t(g.key)}
          </Link>
        );
      })}
    </nav>
  );
}
