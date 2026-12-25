import Form from 'next/form';
import Link from 'next/link';
import { BookCard, ButtonLink, HeaderBand, SearchBar } from '@hl/ui';
import { MessageCircleQuestion } from 'lucide-react';
import { api, load, READER_LANGS } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { HadithBlock } from '@/components/reader/HadithBlock';
import { ContinueReading } from '@/components/ContinueReading';
import { WelcomeHint } from '@/components/Onboarding';
import { TodayPanel } from '@/components/worship/TodayPanel';
import { loadAmaal } from '@/lib/amaal';
import { coverSrc } from '@/lib/cover';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const [home, amaal] = await Promise.all([
    load(api.GET('/v1/home', { params: { query: { locale, langs: READER_LANGS } } })),
    loadAmaal(locale),
  ]);
  const h = home.hadithOfTheDay;
  return (
    <div className="hl-column hl-column--wide">
      <HeaderBand />
      <WelcomeHint locale={locale} />
      <TodayPanel
        locale={locale}
        amaal={{ byMonth: amaal.byMonth, everyMonth: amaal.everyMonth }}
      />

      <ContinueReading locale={locale} />

      <Form action={L.search()} className="section" style={{ marginTop: 24 }}>
        <SearchBar name="q" label={t('search.placeholder')} placeholder={t('search.placeholder')} />
      </Form>

      {h ? (
        <section className="section" aria-labelledby="hotd">
          <div className="section__head">
            <h2 id="hotd">{t('home.hotd')}</h2>
            <Link href={L.hadith(h.id)} className="hl-muted" style={{ fontSize: 13 }}>
              <bdi>{h.citation.text}</bdi>
            </Link>
          </div>
          <HadithBlock h={h} locale={locale} citation={h.citation} compactActions={false} />
        </section>
      ) : null}

      <section className="section" aria-labelledby="books">
        <div className="section__head">
          <h2 id="books">{t('home.featured')}</h2>
          <Link href={L.library()}>{t('common.all')}</Link>
        </div>
        <div className="hl-grid">
          {home.featured.map((b) => {
            const title = pickTitle(b.title, locale);
            return (
              <BookCard
                key={b.slug}
                href={L.book(b.slug)}
                slug={b.slug}
                title={title.text}
                lang={title.lang}
                titleAr={b.title.ar}
                author={b.author ? pickTitle(b.author.name, locale).text : null}
                imageUrl={coverSrc(b.coverUrl)}
              />
            );
          })}
        </div>
      </section>

      <section className="section">
        <ButtonLink href={`/${locale}/ask`} variant="secondary" block>
          <MessageCircleQuestion size={18} strokeWidth={1.5} aria-hidden /> {t('home.askPrompt')}
        </ButtonLink>
      </section>
    </div>
  );
}
