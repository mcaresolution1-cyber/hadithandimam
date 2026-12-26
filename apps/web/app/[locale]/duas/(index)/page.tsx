import { ChipLink, EmptyState, HeaderBand, ListRow } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { DUA_KINDS, duaKind, matchesName, type DuaKind } from '@/lib/dua-kind';
import { SectionTabs } from '@/components/nav/SectionTabs';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: i18n(await localeFrom(params)).t('duas.title') };
}

export default async function DuasPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string; kind?: string; q?: string }>;
}) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const sp = await searchParams;
  // `category` is the older link (dua / ziyarat); `kind` is the finer one.
  const kind: DuaKind | undefined =
    DUA_KINDS.find((k) => k === sp.kind) ?? (sp.category === 'ziyarat' ? 'ziyarat' : undefined);
  const q = (sp.q ?? '').slice(0, 80);
  const { items: all } = await load(
    api.GET('/v1/duas', {
      params: { query: { category: sp.category === 'dua' && !kind ? 'dua' : undefined } },
    }),
  );
  const items = all.filter((d) => (!kind || duaKind(d) === kind) && matchesName(d.title, q));
  const counts = Object.fromEntries(
    DUA_KINDS.map((k) => [k, all.filter((d) => duaKind(d) === k).length]),
  ) as Record<DuaKind, number>;
  const href = (k?: DuaKind) => {
    const p = new URLSearchParams();
    if (k) p.set('kind', k);
    if (q) p.set('q', q);
    const s = p.toString();
    return s ? `${L.duas()}?${s}` : L.duas();
  };
  return (
    <div className="hl-column hl-column--wide">
      <SectionTabs locale={locale} group="worship" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('duas.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('duas.intro')}
        </p>
        <form className="dua-search" role="search" action={L.duas()}>
          {kind ? <input type="hidden" name="kind" value={kind} /> : null}
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={t('duas.searchName')}
            aria-label={t('duas.searchName')}
          />
        </form>
        <div className="hl-cluster dua-kinds">
          <ChipLink href={href()} pressed={!kind}>
            {t('common.all')} <span className="chip-count">{all.length}</span>
          </ChipLink>
          {DUA_KINDS.filter((k) => counts[k] > 0).map((k) => (
            <ChipLink key={k} href={href(k)} pressed={kind === k}>
              {t(`duas.kind.${k}`)} <span className="chip-count">{counts[k]}</span>
            </ChipLink>
          ))}
        </div>
      </header>
      {items.length === 0 ? (
        <EmptyState title={t(all.length && q ? 'duas.noMatch' : 'duas.empty')} />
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
