import type { Metadata } from 'next';
import { BooksAdmin } from '@/components/admin/Books';
import { AdminShell } from '@/components/admin/Shell';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { t } = i18n(await localeFrom(params));
  return {
    title: `${t('admin.books')} · ${t('admin.title')}`,
    robots: { index: false, follow: false },
  };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  return (
    <AdminShell locale={locale} current="books" title={i18n(locale).t('admin.books')} need="admin">
      <BooksAdmin locale={locale} />
    </AdminShell>
  );
}
