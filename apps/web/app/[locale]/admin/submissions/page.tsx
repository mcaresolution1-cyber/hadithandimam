import type { Metadata } from 'next';
import { SubmissionQueue } from '@/components/admin/Submissions';
import { AdminShell } from '@/components/admin/Shell';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { t } = i18n(await localeFrom(params));
  return {
    title: `${t('admin.submissions')} · ${t('admin.title')}`,
    robots: { index: false, follow: false },
  };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  return (
    <AdminShell locale={locale} current="submissions" title={i18n(locale).t('admin.submissions')}>
      <SubmissionQueue locale={locale} />
    </AdminShell>
  );
}
