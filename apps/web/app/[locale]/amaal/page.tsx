import Link from 'next/link';
import { Card, EmptyState, HeaderBand } from '@hl/ui';
import { HIJRI_MONTHS } from '@hl/shared';
import { i18n, localeFrom } from '@/lib/i18n';
import { loadAmaal } from '@/lib/amaal';
import { SectionTabs } from '@/components/nav/SectionTabs';
import { CurrentMonthMark } from '@/components/worship/CurrentMonthMark';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('amaal.title') };
}

/** Amaal by Hijri month (Zad al-Maad) and the taqibaat; the current month is marked on the device. */
export default async function AmaalPage({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const lang = locale === 'ur' || locale === 'ar' ? locale : 'en';
  const a = await loadAmaal(locale);
  const months = Object.keys(a.byMonth).map(Number);
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="worship" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('amaal.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('amaal.intro')}
        </p>
      </header>
      {a.taqibat.length ? (
        <Card>
          <h2 style={{ marginTop: 0, fontSize: 17 }}>{t('amaal.taqibat')}</h2>
          <ul className="hl-list">
            {a.taqibat.map((x) => (
              <li key={x.href}>
                <Link href={x.href}>{x.title}</Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {months.length ? (
        <Card>
          <h2 style={{ marginTop: 0, fontSize: 17 }}>{t('amaal.allMonths')}</h2>
          <p className="hl-muted" style={{ marginTop: 0, fontSize: 13 }}>
            {t('amaal.from')}
          </p>
          <ul className="hl-list amaal-months">
            {Array.from({ length: 12 }, (_, i) => i + 1)
              .filter((m) => a.byMonth[m])
              .map((m) => (
                <li key={m} id={`month-${m}`} className="amaal-month">
                  <span className="amaal-month__name">
                    {HIJRI_MONTHS[lang][m - 1]}{' '}
                    <CurrentMonthMark month={m} label={t('amaal.current')} />
                  </span>
                  {a.byMonth[m]!.map((c) => (
                    <Link
                      key={c.href}
                      href={c.href}
                      lang="ar"
                      dir="rtl"
                      className="amaal-month__link"
                    >
                      {c.title}
                    </Link>
                  ))}
                </li>
              ))}
            {a.everyMonth ? (
              <li className="amaal-month">
                <span className="amaal-month__name">{t('amaal.everyMonth')}</span>
                <Link href={a.everyMonth.href} lang="ar" dir="rtl" className="amaal-month__link">
                  {a.everyMonth.title}
                </Link>
              </li>
            ) : null}
          </ul>
        </Card>
      ) : (
        <EmptyState title={t('amaal.unavailable')} />
      )}
    </div>
  );
}
