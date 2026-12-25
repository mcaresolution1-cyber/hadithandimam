import { BookA, BookText, FileText, Hand, Info, Settings, Users } from 'lucide-react';
import { Card, HeaderBand } from '@hl/ui';
import { i18n, localeFrom } from '@/lib/i18n';
import { links } from '@/lib/links';
import { ExploreAdmin } from '@/components/nav/ExploreAdmin';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: i18n(await localeFrom(params)).t('explore.title') };
}

const icon = { size: 24, strokeWidth: 1.5, 'aria-hidden': true } as const;

/** Every section beyond the five main tabs, one tap away on mobile. */
export default async function ExplorePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const items = [
    { href: L.quran(), title: t('nav.quran'), sub: t('explore.quran'), el: <BookText {...icon} /> },
    { href: L.duas(), title: t('duas.title'), sub: t('explore.duas'), el: <Hand {...icon} /> },
    { href: L.pdfs(), title: t('nav.pdfs'), sub: t('explore.pdfs'), el: <FileText {...icon} /> },
    {
      href: L.dictionary(),
      title: t('nav.dictionary'),
      sub: t('explore.dictionary'),
      el: <BookA {...icon} />,
    },
    {
      href: L.narrators(),
      title: t('nav.narrators'),
      sub: t('explore.narrators'),
      el: <Users {...icon} />,
    },
    {
      href: L.settings(),
      title: t('nav.settings'),
      sub: t('explore.settings'),
      el: <Settings {...icon} />,
    },
    {
      href: `/${locale}/sources`,
      title: t('nav.sources'),
      sub: t('explore.sources'),
      el: <Info {...icon} />,
    },
  ];
  return (
    <div className="hl-column hl-column--wide">
      <HeaderBand />
      <header className="page-head">
        <h1>{t('explore.title')}</h1>
      </header>
      <ul className="explore-grid" role="list">
        {items.map((i) => (
          <li key={i.href}>
            <Card href={i.href} className="explore-card">
              <span className="explore-card__icon">{i.el}</span>
              <span className="explore-card__title">{i.title}</span>
              <span className="explore-card__sub hl-muted">{i.sub}</span>
            </Card>
          </li>
        ))}
        <ExploreAdmin locale={locale} />
      </ul>
    </div>
  );
}
