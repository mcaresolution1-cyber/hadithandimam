import type { Metadata } from 'next';
import { OfflineReader } from '@/components/pwa/OfflineReader';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('offline.title'), robots: { index: false } };
}

/**
 * Precached by the service worker and served for any page that is not available offline. It reads
 * the address bar and, when the page belongs to a downloaded book, renders it from IndexedDB.
 */
export default async function OfflinePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  return <OfflineReader locale={locale} />;
}
