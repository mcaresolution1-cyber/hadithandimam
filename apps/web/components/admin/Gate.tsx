'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ButtonLink, EmptyState, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { useSession } from '../Session';

export type AdminRole = 'reviewer' | 'admin';
const RANK = { reader: 0, contributor: 1, reviewer: 2, admin: 3 } as const;

/** Shows children only to reviewers (or admins, with need="admin"). The API checks again. */
export function AdminGate({
  locale,
  need = 'reviewer',
  children,
}: {
  locale: Locale;
  need?: AdminRole;
  children: ReactNode;
}) {
  const t = translator(locale);
  const { user, loading } = useSession();
  if (loading) return <Skeleton lines={6} />;
  if (!user)
    return (
      <EmptyState
        title={t('admin.denied')}
        action={
          <ButtonLink variant="primary" href={`/${locale}/signin?next=/${locale}/admin`}>
            {t('auth.signIn')}
          </ButtonLink>
        }
      />
    );
  if (RANK[user.role] < RANK[need]) return <EmptyState title={t('admin.denied')} />;
  return <>{children}</>;
}

export function AdminNav({ locale, current }: { locale: Locale; current: string }) {
  const t = translator(locale);
  const { user } = useSession();
  const isAdmin = user?.role === 'admin';
  const items: [string, string, boolean][] = [
    ['', t('admin.dashboard'), true],
    ['translations', t('admin.translations'), true],
    ['submissions', t('admin.submissions'), true],
    ['requests', t('admin.requests'), true],
    ['glossary', t('admin.glossary'), true],
    ['pdfs', t('admin.pdfs'), true],
    ['ocr', t('admin.ocr'), true],
    ['audio', t('nav.adminAudio'), true],
    ['books', t('admin.books'), isAdmin],
    ['sync', t('admin.sync'), isAdmin],
    ['users', t('admin.users'), isAdmin],
    ['audit', t('admin.audit'), isAdmin],
  ];
  return (
    <nav className="admin-nav" aria-label={t('admin.title')}>
      {items
        .filter(([, , show]) => show)
        .map(([path, label]) => (
          <Link
            key={path}
            href={`/${locale}/admin${path ? `/${path}` : ''}`}
            aria-current={current === path ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
    </nav>
  );
}
