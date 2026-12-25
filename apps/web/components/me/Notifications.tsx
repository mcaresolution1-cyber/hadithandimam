'use client';

import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { ButtonLink, EmptyState, ListRow, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import type { ApiResponse } from '@hl/api-client';
import { browserApi } from '@/lib/browser-api';
import { useSession } from '../Session';

type Item = ApiResponse<'listNotifications'>['items'][number];

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
/** Only same-site paths are followed from a notification (never an outside link). */
const safePath = (v: unknown) => {
  const s = str(v);
  return s && s.startsWith('/') && !s.startsWith('//') ? s : undefined;
};

/** In-app notifications (review decisions on the reader's contributions, …); read on view. */
export function NotificationsList({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user, loading } = useSession();
  const [items, setItems] = useState<Item[] | null>(null);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void browserApi()
      .GET('/v1/me/notifications')
      .then(({ data }) => {
        if (!live || !data) return;
        setItems(data.items);
        if (data.items.some((n) => !n.readAt))
          void browserApi().POST('/v1/me/notifications/read', { body: {} });
      });
    return () => {
      live = false;
    };
  }, [user]);

  if (loading || (user && !items)) return <Skeleton lines={4} />;
  if (!user)
    return (
      <EmptyState
        title={t('notif.signIn')}
        action={
          <ButtonLink variant="primary" href={`/${locale}/signin?next=/${locale}/me/notifications`}>
            {t('auth.signIn')}
          </ButtonLink>
        }
      />
    );
  if (!items!.length)
    return <EmptyState title={t('notif.empty')}>{t('notif.emptyHint')}</EmptyState>;
  return (
    <ul className="hl-list" aria-label={t('notif.title')}>
      {items!.map((n) => (
        <ListRow
          key={n.id}
          href={safePath(n.payload.url)}
          leading={<Bell size={20} strokeWidth={1.5} aria-hidden />}
          title={
            <>
              {!n.readAt ? (
                <span className="notif-dot" role="img" aria-label={t('notif.unread')} />
              ) : null}
              {str(n.payload.title) ?? n.type}
            </>
          }
          subtitle={str(n.payload.body) ?? undefined}
          meta={new Date(n.createdAt).toLocaleDateString(locale)}
        />
      ))}
    </ul>
  );
}
