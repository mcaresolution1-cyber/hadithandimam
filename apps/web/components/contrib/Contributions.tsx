'use client';

import { useEffect, useState } from 'react';
import { ButtonLink, EmptyState, ListRow, Skeleton } from '@hl/ui';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { links } from '@/lib/links';
import { useSession } from '../Session';

type Item = ApiResponse<'listMySubmissions'>['items'][number];

/** The reader's own suggestions and what reviewers decided. */
export function Contributions({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user, loading } = useSession();
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    if (!user) return;
    void browserApi()
      .GET('/v1/me/submissions')
      .then(({ data }) => setItems(data?.items ?? []));
  }, [user]);
  if (!loading && !user)
    return (
      <EmptyState
        title={t('contrib.signIn')}
        action={
          <ButtonLink variant="primary" href={`/${locale}/signin?next=/${locale}/me/contributions`}>
            {t('auth.signIn')}
          </ButtonLink>
        }
      />
    );
  if (!items) return <Skeleton lines={4} />;
  if (!items.length)
    return <EmptyState title={t('contrib.none')}>{t('contrib.reviewFirst')}</EmptyState>;
  const L = links(locale);
  return (
    <ul className="hl-list" data-testid="contributions">
      {items.map((s) => {
        const p = s.payload as { text?: string; suggested?: string; title?: string };
        return (
          <ListRow
            key={s.id}
            href={s.entityType === 'hadith' && s.entityId ? L.hadith(s.entityId) : undefined}
            title={<bdi dir="auto">{(p.title ?? p.text ?? p.suggested ?? '').slice(0, 140)}</bdi>}
            subtitle={
              <>
                {t(`contrib.kind.${s.kind}`)} · {new Date(s.createdAt).toLocaleDateString(locale)}
                {s.reviewerNote ? ` · ${t('contrib.reviewerNote', { note: s.reviewerNote })}` : ''}
              </>
            }
            meta={
              <span className={`contrib-status contrib-status--${s.status}`}>
                {t(`contrib.status.${s.status}`)}
              </span>
            }
          />
        );
      })}
    </ul>
  );
}
