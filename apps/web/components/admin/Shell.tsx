import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Locale } from '@hl/shared';
import { i18n } from '@/lib/i18n';
import { AdminGate, AdminNav, type AdminRole } from './Gate';

/** Admin page frame: title, section nav and the role gate. Desktop-first, usable on phones. */
export function AdminShell({
  locale,
  current,
  title,
  need,
  children,
}: {
  locale: Locale;
  current: string;
  title: string;
  need?: AdminRole;
  children: ReactNode;
}) {
  const { t } = i18n(locale);
  return (
    <div className="hl-wide admin">
      <header className="page-head">
        <Link className="page-head__eyebrow" href={`/${locale}/admin`}>
          {t('admin.title')}
        </Link>
        <h1>{title}</h1>
      </header>
      <AdminNav locale={locale} current={current} />
      <AdminGate locale={locale} need={need}>
        {children}
      </AdminGate>
    </div>
  );
}
