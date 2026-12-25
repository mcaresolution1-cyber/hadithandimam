import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ResetForm } from '@/components/auth/AuthForms';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('auth.reset'), robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  return (
    <Suspense>
      <ResetForm locale={locale} />
    </Suspense>
  );
}
