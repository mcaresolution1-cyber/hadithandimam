import { HeaderBand, TranslationBadge } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { ReaderControls } from '@/components/ReaderControls';

type Params = Promise<{ locale: string; slug: string }>;

async function getDua(slug: string) {
  return load(
    api.GET('/v1/duas/{slug}', { params: { path: { slug }, query: { langs: 'ur,en' } } }),
  );
}

export async function generateMetadata({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  return { title: pickTitle((await getDua((await params).slug)).title, locale).text };
}

export default async function DuaPage({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const d = await getDua((await params).slug);
  const title = pickTitle(d.title, locale);
  return (
    <div className="hl-column">
      <HeaderBand />
      <header className="page-head">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <h1 lang={title.lang} style={{ margin: 0 }}>
            {title.text}
          </h1>
          <ReaderControls locale={locale} />
        </div>
      </header>
      <article className="hl-card hl-stack">
        {d.segments.map((s, i) => (
          <div key={i} className="hl-stack" style={{ gap: 4 }}>
            <p className="hl-ar" lang="ar" dir="rtl" style={{ margin: 0 }}>
              {s.ar}
            </p>
            {s.translit ? (
              <p className="hl-translit" style={{ margin: 0 }}>
                {s.translit}
              </p>
            ) : null}
          </div>
        ))}
      </article>
      {d.translations.map((x) => (
        <section key={x.id} className="section" data-tr-lang={x.lang}>
          <p
            className={x.lang === 'ur' ? 'hl-ur' : 'hl-en'}
            lang={x.lang}
            dir={x.lang === 'ur' ? 'rtl' : 'ltr'}
          >
            {x.text}
          </p>
          <TranslationBadge kind={x.label.kind} label={t(`tr.${x.label.kind}`)} />
        </section>
      ))}
    </div>
  );
}
