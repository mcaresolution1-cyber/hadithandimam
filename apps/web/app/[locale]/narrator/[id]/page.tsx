import { notFound } from 'next/navigation';
import { Card, HeaderBand } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';

type Params = Promise<{ locale: string; id: string }>;

async function getNarrator(id: string) {
  if (!/^\d+$/.test(id)) notFound();
  return load(api.GET('/v1/narrators/{id}', { params: { path: { id: Number(id) } } }));
}

export async function generateMetadata({ params }: { params: Params }) {
  const n = await getNarrator((await params).id);
  return { title: n.nameEn ?? n.nameAr };
}

export default async function NarratorPage({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const n = await getNarrator((await params).id);
  return (
    <div className="hl-column">
      <HeaderBand />
      <header className="page-head">
        <span className="page-head__eyebrow">{t('narrator.title')}</span>
        <h1 className="hl-ar" lang="ar" dir="rtl" style={{ margin: 0 }}>
          {n.nameAr}
        </h1>
        {n.nameEn ? <p style={{ margin: 0 }}>{n.nameEn}</p> : null}
      </header>
      <dl className="meta-grid">
        {n.kunya ? (
          <>
            <dt>Kunya</dt>
            <dd lang="ar">{n.kunya}</dd>
          </>
        ) : null}
        {n.deathYearAh ? (
          <>
            <dt>{t('narrator.died')}</dt>
            <dd>{n.deathYearAh} AH</dd>
          </>
        ) : null}
        {n.tabaqa ? (
          <>
            <dt>{t('narrator.tabaqa')}</dt>
            <dd>{n.tabaqa}</dd>
          </>
        ) : null}
        <dt>{t('narrator.hadith')}</dt>
        <dd>{n.hadithCount}</dd>
      </dl>
      {n.bio ? <p className="hl-en">{n.bio}</p> : null}
      {n.opinions.length ? (
        <section className="section">
          <h2>{t('narrator.opinions')}</h2>
          <Card>
            <ul className="hl-list">
              {n.opinions.map((o, i) => (
                <li key={i} className="hl-row">
                  <span className="hl-row__main">
                    <span className="hl-row__title">{o.verdict}</span>
                    <span className="hl-row__sub">
                      {o.scholar}
                      {o.sourceRef ? ` · ${o.sourceRef}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
