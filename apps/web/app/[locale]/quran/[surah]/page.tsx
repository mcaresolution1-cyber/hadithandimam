import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ButtonLink, Divider, HeaderBand } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';
import { getPrefs } from '@/lib/prefs';
import { links } from '@/lib/links';
import { MushafPages } from '@/components/quran/MushafPages';
import { AyahJump } from '@/components/quran/AyahJump';
import { ReadingPill } from '@/components/reader/ReadingPill';
import { SwipeNav } from '@/components/SwipeNav';
import { ListenButton } from '@/components/audio/Player';

type Params = Promise<{ locale: string; surah: string }>;
type Search = Promise<{ words?: string; view?: string }>;

async function getSurah(n: string, script: 'uthmani' | 'indopak', words: boolean) {
  if (!/^\d+$/.test(n) || Number(n) < 1 || Number(n) > 114) notFound();
  return load(
    api.GET('/v1/quran/surahs/{n}', {
      params: {
        path: { n: Number(n) },
        query: { translations: 'ur,en', script, words: words ? 'true' : 'false' },
      },
    }),
  );
}

export async function generateMetadata({ params }: { params: Params }) {
  const p = await params;
  const s = await getSurah(p.surah, 'uthmani', false);
  return { title: `${s.number}. ${s.name.en ?? s.name.ar}` };
}

/** Surah reader: Uthmani or Indo-Pak text, toggled translations, optional word by word. */
export default async function SurahPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const p = await params;
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const prefs = await getPrefs();
  const sp = await searchParams;
  const mushaf = sp.view === 'mushaf';
  const words = !mushaf && sp.words === '1';
  const s = await getSurah(p.surah, prefs.script, words);
  const n = s.number;
  // One translation per language for the main view.
  const pick = (tr: (typeof s.ayahs)[number]['translations']) => {
    const seen = new Set<string>();
    return tr.filter((x) => !seen.has(x.lang) && seen.add(x.lang));
  };
  const translators = [
    ...new Set(s.ayahs.flatMap((x) => pick(x.translations).map((tr) => tr.translator))),
  ].filter(Boolean);

  return (
    <div className="hl-column">
      <SwipeNav prev={n > 1 ? L.quran(n - 1) : null} next={n < 114 ? L.quran(n + 1) : null} />
      <ReadingPill
        locale={locale}
        quran
        prev={n > 1 ? L.quran(n - 1) : null}
        next={n < 114 ? L.quran(n + 1) : null}
        indexHref={L.quran()}
        listen={
          s.ayahs[0]
            ? {
                entity: 'ayah',
                id: s.ayahs[0].id,
                title: `${s.name.en ?? s.name.ar} ${s.ayahs[0].verseKey}`,
                href: `${L.quran(n)}#ayah-1`,
                prev: null,
                next: s.ayahs[1]?.id ?? null,
                recite: {
                  surah: n,
                  ayah: s.ayahs[0].ayahNo,
                  count: s.ayahCount,
                  name: s.name.en ?? s.name.ar ?? `Surah ${n}`,
                  href: L.quran(n),
                },
                texts: {
                  en: s.ayahs[0].translations.find((x) => x.lang === 'en')?.text,
                  ur: s.ayahs[0].translations.find((x) => x.lang === 'ur')?.text,
                },
              }
            : null
        }
      />
      <HeaderBand />
      <header className="page-head" style={{ textAlign: 'center', justifyItems: 'center' }}>
        <span className="page-head__eyebrow">
          {n} · {s.revelationPlace === 'Medinan' ? t('quran.medinan') : t('quran.meccan')} ·{' '}
          {s.ayahCount} {t('quran.ayahs')}
        </span>
        <h1 className="hl-quran" lang="ar" dir="rtl" style={{ margin: 0 }}>
          سورة {s.name.ar}
        </h1>
        {s.name.en ? <p style={{ margin: 0 }}>{s.name.en}</p> : null}
        <div className="toolbar" role="group" aria-label={t('quran.view')}>
          <Link
            className="hl-chip"
            aria-current={!words && !mushaf ? 'true' : undefined}
            data-selected={!words && !mushaf ? '' : undefined}
            href={L.quran(n)}
          >
            {t('quran.viewTranslation')}
          </Link>
          {/* Offered only where word-by-word data has been imported. */}
          {s.wordsAvailable ? (
            <Link
              className="hl-chip"
              aria-current={words ? 'true' : undefined}
              data-selected={words ? '' : undefined}
              href={words ? L.quran(n) : `${L.quran(n)}?words=1`}
            >
              {t('quran.words')}
            </Link>
          ) : null}
          <Link
            className="hl-chip"
            aria-current={mushaf ? 'true' : undefined}
            data-selected={mushaf ? '' : undefined}
            href={`${L.quran(n)}?view=mushaf`}
            data-testid="view-mushaf"
          >
            {t('quran.mushaf')}
          </Link>
        </div>
        <AyahJump locale={locale} count={s.ayahCount} />
      </header>
      {mushaf ? (
        <MushafPages
          ayahs={s.ayahs.map((a) => ({ id: a.id, no: a.ayahNo, text: a.text }))}
          surah={n}
          pageLabel={(p) => t('quran.page', { n: p })}
          bismillah={n !== 1 && n !== 9}
        />
      ) : (
        <ol style={{ listStyle: 'none', padding: 0, margin: 0 }} className="hl-stack">
          {s.ayahs.map((a) => (
            <li key={a.id} id={`ayah-${a.ayahNo}`} className="hl-card hl-hadith-card">
              <div className="hl-hadith-card__head">
                <span className="hl-hadith-card__no hl-ref">{a.verseKey}</span>
                <ListenButton
                  locale={locale}
                  item={{
                    entity: 'ayah',
                    id: a.id,
                    title: `${s.name.en ?? s.name.ar} ${a.verseKey}`,
                    href: `${L.quran(n)}#ayah-${a.ayahNo}`,
                    prev: null,
                    next: null,
                    // A human Qari recites from this ayah on. The Quran itself is never
                    // machine-read: the device voice only ever reads the translation.
                    recite: {
                      surah: n,
                      ayah: a.ayahNo,
                      count: s.ayahCount,
                      name: s.name.en ?? s.name.ar ?? `Surah ${n}`,
                      href: L.quran(n),
                    },
                    texts: {
                      en: a.translations.find((x) => x.lang === 'en')?.text,
                      ur: a.translations.find((x) => x.lang === 'ur')?.text,
                    },
                  }}
                />
              </div>
              <div className="hl-hadith-card__body">
                <div className="hl-hadith-card__ar">
                  <p className="hl-quran" lang="ar" dir="rtl" style={{ margin: 0 }}>
                    {a.text}{' '}
                    <span className="hl-ref">
                      ﴿{new Intl.NumberFormat('ar-u-nu-arab').format(a.ayahNo)}﴾
                    </span>
                  </p>
                  {a.words?.length ? (
                    <div
                      className="hl-cluster"
                      dir="rtl"
                      style={{ marginTop: 12, alignItems: 'flex-start' }}
                    >
                      {a.words.map((w) => (
                        <span
                          key={w.position}
                          className="hl-stack"
                          style={{ gap: 2, textAlign: 'center' }}
                        >
                          <span className="hl-quran" lang="ar" style={{ fontSize: 22 }}>
                            {w.textAr}
                          </span>
                          {w.transliteration ? (
                            <span className="hl-translit" style={{ fontSize: 12 }}>
                              {w.transliteration}
                            </span>
                          ) : null}
                          <span style={{ fontSize: 12 }}>
                            {locale === 'ur'
                              ? (w.translationUr ?? w.translationEn)
                              : w.translationEn}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
                {a.translations.length ? (
                  <div className="hl-hadith-card__tr">
                    {pick(a.translations).map((x) => (
                      <div key={x.id} data-tr-lang={x.lang}>
                        <p
                          className={x.lang === 'ur' ? 'hl-ur' : 'hl-en'}
                          lang={x.lang}
                          dir={x.lang === 'ur' ? 'rtl' : 'ltr'}
                          style={{ margin: 0 }}
                        >
                          {x.text}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
      {/* Credits once, at the end, instead of a name under every ayah. */}
      <p className="hl-muted" style={{ fontSize: 12, marginTop: 24 }}>
        {translators.length ? `${t('quran.translation')}: ${translators.join(', ')} · ` : ''}
        {s.source.attribution}
      </p>
      <Divider />
      <nav className="pager">
        {n > 1 ? <ButtonLink href={L.quran(n - 1)}>{t('common.prev')}</ButtonLink> : <span />}
        {n < 114 ? (
          <ButtonLink href={L.quran(n + 1)} variant="primary">
            {t('common.next')}
          </ButtonLink>
        ) : null}
      </nav>
    </div>
  );
}
