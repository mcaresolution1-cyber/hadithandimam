import { ChipLink, EmptyState, HeaderBand, ListRow } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { SectionTabs } from '@/components/nav/SectionTabs';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: i18n(await localeFrom(params)).t('duas.title') };
}

export default async function DuasPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const c = (await searchParams).category;
  const category = c === 'dua' || c === 'ziyarat' ? c : undefined;
  const { items } = await load(api.GET('/v1/duas', { params: { query: { category } } }));
  return (
    <div className="hl-column hl-column--wide">
      <SectionTabs locale={locale} group="worship" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('duas.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('duas.intro')}
        </p>
        <div className="hl-cluster">
          <ChipLink href={L.duas()} pressed={!category}>
            {t('common.all')}
          </ChipLink>
          <ChipLink href={`${L.duas()}?category=dua`} pressed={category === 'dua'}>
            {t('duas.title')}
          </ChipLink>
          <ChipLink href={`${L.duas()}?category=ziyarat`} pressed={category === 'ziyarat'}>
            {t('duas.ziyarat')}
          </ChipLink>
        </div>
      </header>
      {items.length === 0 ? (
        <EmptyState title={t('duas.empty')} />
      ) : (
        <ul className="hl-list">
          {items.map((d) => {
            const title = pickTitle(d.title, locale);
            return (
              <ListRow
                key={d.slug}
                href={L.duas(d.slug)}
                title={title.text}
                lang={title.lang}
                meta={
                  d.title.ar && title.lang !== 'ar' ? (
                    <span lang="ar">{d.title.ar}</span>
                  ) : undefined
                }
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
