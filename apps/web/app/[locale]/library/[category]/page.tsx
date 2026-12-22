import { notFound } from 'next/navigation';
import { CATEGORIES, LibraryView } from '@/components/LibraryView';
import { i18n, localeFrom } from '@/lib/i18n';

type Params = Promise<{ locale: string; category: string }>;
const valid = (c: string): c is (typeof CATEGORIES)[number] =>
  (CATEGORIES as readonly string[]).includes(c);

export async function generateMetadata({ params }: { params: Params }) {
  const p = await params;
  const { t } = i18n(await localeFrom(params));
  return { title: valid(p.category) ? t(`cat.${p.category}`) : t('library.title') };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string>>;
}) {
  const { category } = await params;
  if (!valid(category)) notFound();
  return (
    <LibraryView
      locale={await localeFrom(params)}
      category={category}
      search={await searchParams}
    />
  );
}
