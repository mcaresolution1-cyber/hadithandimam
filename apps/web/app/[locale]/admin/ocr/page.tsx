import type { Metadata } from 'next';
import { OcrReview } from '@/components/admin/OcrReview';
import { AdminShell } from '@/components/admin/Shell';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { t } = i18n(await localeFrom(params));
  return {
    title: `${t('admin.ocr')} · ${t('admin.title')}`,
    robots: { index: false, follow: false },
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ pdf?: string }>;
}) {
  const locale = await localeFrom(params);
  const pdf = Number((await searchParams).pdf) || undefined;
  return (
    <AdminShell locale={locale} current="ocr" title={i18n(locale).t('admin.ocr')}>
      <OcrReview locale={locale} pdf={pdf} />
    </AdminShell>
  );
}
