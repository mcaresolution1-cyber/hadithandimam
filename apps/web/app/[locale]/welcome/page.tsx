import type { Metadata } from 'next';
import { Onboarding } from '@/components/Onboarding';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('onboarding.title'), robots: { index: false } };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const locale = await localeFrom(params);
  const step = Math.min(4, Math.max(0, Number((await searchParams).step) || 0));
  return <Onboarding locale={locale} initialStep={step} />;
}
