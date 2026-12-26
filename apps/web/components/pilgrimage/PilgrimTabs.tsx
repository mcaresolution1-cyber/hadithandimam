import Link from 'next/link';
import { translator, type Locale } from '@hl/shared';

/** Ziyarat places | Hajj & Umrah. */
export function PilgrimTabs({ locale, current }: { locale: Locale; current: 'places' | 'hajj' }) {
  const t = translator(locale);
  return (
    <nav className="hl-cluster pilgrim-tabs" aria-label={t('pilgrim.title')}>
      <Link
        href={`/${locale}/pilgrimage`}
        className="hl-chip"
        aria-current={current === 'places' ? 'page' : undefined}
        data-selected={current === 'places' ? '' : undefined}
      >
        {t('pilgrim.places')}
      </Link>
      <Link
        href={`/${locale}/pilgrimage/hajj`}
        className="hl-chip"
        aria-current={current === 'hajj' ? 'page' : undefined}
        data-selected={current === 'hajj' ? '' : undefined}
      >
        {t('pilgrim.hajj')}
      </Link>
    </nav>
  );
}
