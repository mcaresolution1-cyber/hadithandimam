import Link from 'next/link';
import { HeaderBand } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';
import { links } from '@/lib/links';
import { WordView } from '@/components/dictionary/WordView';
import { Occurrences } from '@/components/dictionary/Occurrences';

type Params = Promise<{ locale: string; word: string }>;

async function getWord(word: string) {
  return load(api.GET('/v1/dictionary/lookup', { params: { query: { word } } }));
}

async function getOccurrences(lemma: number) {
  return load(
    api.GET('/v1/dictionary/occurrences', { params: { query: { lemma, offset: 0, limit: 20 } } }),
  );
}

const wordOf = async (params: Params) => decodeURIComponent((await params).word).slice(0, 100);

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  const data = await getWord(await wordOf(params));
  const top = data.analyses[0];
  return {
    title: `${top?.lemma ?? data.form} · ${t('dict.title')}`,
    description: top?.glossEn ?? undefined,
  };
}

export default async function WordPage({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const word = await wordOf(params);
  const data = await getWord(word);
  const top = data.analyses[0];
  const occ = top ? await getOccurrences(top.lemmaId) : null;
  return (
    <div className="hl-column">
      <HeaderBand />
      <nav className="hl-muted dict-crumbs" aria-label="Breadcrumb">
        <Link href={links(locale).dictionary()}>{t('dict.title')}</Link>
      </nav>
      <h1 className="hl-visually-hidden">
        <bdi lang="ar">{top?.lemma ?? data.form}</bdi>
      </h1>
      <article className="hl-card dict-page">
        <WordView
          data={data}
          locale={locale}
          occurrences={
            top && occ ? (
              <Occurrences
                locale={locale}
                lemmaId={top.lemmaId}
                total={occ.total}
                initial={occ.items}
                marks={occ.marks}
              />
            ) : null
          }
        />
      </article>
    </div>
  );
}
