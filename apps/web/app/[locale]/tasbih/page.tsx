import { HeaderBand } from '@hl/ui';
import { normalizeArabic } from '@hl/shared';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';
import { links } from '@/lib/links';
import { SectionTabs } from '@/components/nav/SectionTabs';
import { TasbihView } from '@/components/worship/TasbihView';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('tasbih.title') };
}

/**
 * The hadith the Zahra tasbih follows, found in the imported library (Al-Kafi, abu Basir from
 * Abu Abd Allah: begin with 34 takbir, then 33 tahmid, then 33 tasbih). Looked up by search and
 * checked against its text, so no id is hard-coded; if it is not there, no source is shown.
 */
async function zahraSource(locale: Awaited<ReturnType<typeof localeFrom>>) {
  try {
    const res = await load(
      api.GET('/v1/search', {
        params: {
          query: { q: 'Tasbih Fatimah begin Takbir thirty-four', scope: 'hadith', limit: 5 },
        },
      }),
    );
    const hits = res.groups.find((g) => g.scope === 'hadith')?.hits ?? [];
    for (const h of hits) {
      const id = Number(String(h.id).replace(/^h/, ''));
      if (!id) continue;
      const d = await load(api.GET('/v1/hadith/{id}', { params: { path: { id } } }));
      const en = d.translations.find((x) => x.lang === 'en')?.text ?? '';
      if (
        !/thirty-four/i.test(en) ||
        !/Takbir/i.test(en) ||
        !normalizeArabic(d.textAr ?? '').includes(normalizeArabic('تسبيح فاطمة'))
      )
        continue;
      const quote = en.match(/“([^”]+)”/)?.[1] ?? en;
      return { href: links(locale).hadith(id), label: d.citation.text, text: quote };
    }
  } catch {
    /* no source shown */
  }
  return null;
}

export default async function Page({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const source = await zahraSource(locale);
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="today" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('tasbih.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('tasbih.intro')}
        </p>
      </header>
      <TasbihView locale={locale} source={source} />
    </div>
  );
}
