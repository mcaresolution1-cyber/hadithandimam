'use client';

import { Shield } from 'lucide-react';
import { Card } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { useSession } from '../Session';

/** The admin entry on Explore, for admins and reviewers only. */
export function ExploreAdmin({ locale }: { locale: Locale }) {
  const { user } = useSession();
  if (user?.role !== 'admin' && user?.role !== 'reviewer') return null;
  const t = translator(locale);
  return (
    <li>
      <Card href={`/${locale}/admin`} className="explore-card">
        <span className="explore-card__icon">
          <Shield size={24} strokeWidth={1.5} aria-hidden />
        </span>
        <span className="explore-card__title">{t('nav.admin')}</span>
        <span className="explore-card__sub hl-muted">{t('explore.admin')}</span>
      </Card>
    </li>
  );
}
