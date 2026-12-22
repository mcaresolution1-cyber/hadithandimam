'use client';

import { useEffect, useState } from 'react';
import { ListRow } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { recentProgress } from '@/lib/personal';
import type { LocalProgress } from '@/lib/local-db';

/** "Continue reading" from this device's progress (merged with the account's after sign-in). */
export function ContinueReading({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [items, setItems] = useState<LocalProgress[] | null>(null);
  useEffect(() => {
    void recentProgress(3)
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  if (!items?.length) return null;
  return (
    <section className="section" aria-labelledby="continue">
      <h2 id="continue">{t('home.continue')}</h2>
      <ul className="hl-list">
        {items.map((p) => (
          <ListRow
            key={p.bookSlug}
            href={p.href}
            title={p.bookTitle}
            subtitle={<bdi>{p.label}</bdi>}
            meta={`${Math.round(p.position)}%`}
          />
        ))}
      </ul>
    </section>
  );
}
