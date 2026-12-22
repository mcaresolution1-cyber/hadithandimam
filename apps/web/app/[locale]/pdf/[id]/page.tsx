import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TranslationBadge } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { BADGE_KIND, PdfReader } from '@/components/pdf/PdfReader';

type Params = Promise<{ locale: string; id: string }>;
type Search = Promise<{ page?: string }>;

const getPdf = (id: number) => load(api.GET('/v1/pdfs/{id}', { params: { path: { id } } }));

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}): Promise<Metadata> {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const info = await getPdf(Number((await params).id));
  const n = Number((await searchParams).page) || 1;
  return {
    title: `${pickTitle(info.book.title, locale).text} · ${t('pdf.pageOf', { n, total: info.pages })}`,
  };
}

export default async function PdfPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const info = await getPdf(id);
  const n = Math.min(Math.max(1, Number((await searchParams).page) || 1), Math.max(1, info.pages));
  const page = await load(api.GET('/v1/pdfs/{id}/pages/{n}', { params: { path: { id, n } } }));
  const title = pickTitle(info.book.title, locale);
  const allText = info.ocr.unreviewedPages
    ? 'ocr-unreviewed'
    : info.ocr.reviewedPages
      ? 'ocr-reviewed'
      : 'text-layer';
  return (
    <div className="hl-wide pdf-shell">
      <nav className="hl-muted pdf-crumbs" aria-label="Breadcrumb">
        <Link href={links(locale).book(info.book.slug)}>{title.text}</Link> › PDF
      </nav>
      <header className="pdf-head">
        <h1 lang={title.lang}>{title.text}</h1>
        <p className="hl-muted pdf-meta">
          <bdi>
            {[
              info.edition,
              info.publisher,
              info.translator,
              info.license ? `${t('book.licence')}: ${info.license}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </bdi>{' '}
          <TranslationBadge kind={BADGE_KIND[allText]} label={t(`pdf.badge.${allText}`)} />
        </p>
        <p className="hl-muted pdf-source">
          {t('book.source')}:{' '}
          {info.source.url ? (
            <a href={info.source.url} rel="noopener">
              {info.source.name}
            </a>
          ) : (
            info.source.name
          )}
          {info.attribution ? <bdi> · {info.attribution}</bdi> : null}
        </p>
      </header>
      <PdfReader locale={locale} info={info} initial={page} />
    </div>
  );
}
