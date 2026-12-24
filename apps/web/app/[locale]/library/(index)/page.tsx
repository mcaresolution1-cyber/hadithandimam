import { LibraryView } from '@/components/LibraryView';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('library.title') };
}

export default async function LibraryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  return <LibraryView locale={await localeFrom(params)} search={await searchParams} />;
}
