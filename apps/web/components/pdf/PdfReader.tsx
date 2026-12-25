'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Languages,
  Maximize2,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { unwrap, type components } from '@hl/api-client';
import { Button, Input, TranslationBadge, type TranslationKind } from '@hl/ui';
import { Segmented, useToast } from '@hl/ui/client';
import { formatNumber, translator, type Locale } from '@hl/shared';
import { browserApi, errorOf } from '@/lib/browser-api';
import { recordReading } from '@/lib/personal';
import { BookmarkButton } from '../BookmarkButton';
import { Highlight } from '../search/Highlight';
import { useSession } from '../Session';

type Info = components['schemas']['PdfInfo'];
type Page = components['schemas']['PdfPage'];
type Hit = components['schemas']['PdfSearchResult']['hits'][number];
type Paper = 'paper' | 'sepia' | 'night';

const MARK_START = '\uE000';
const MARK_END = '\uE001';
export const BADGE_KIND: Record<Page['badge'], TranslationKind> = {
  'text-layer': 'published',
  'ocr-reviewed': 'machine_approved',
  'ocr-unreviewed': 'machine_pending',
};
const api = (path: string) => `/api${path}`;
const ZOOMS = [50, 67, 80, 100, 125, 150, 200];

/**
 * PDF reader (spec §8.3): page image with zoom and page colour, the page's text with its trust
 * badge and doubtful OCR lines, in-book search, thumbnails, cached page translation, citation and
 * bookmarks. Pages load from the API one at a time; the URL keeps ?page=n.
 */
export function PdfReader({
  locale,
  info,
  initial,
}: {
  locale: Locale;
  info: Info;
  initial: Page;
}) {
  const t = translator(locale);
  const toast = useToast();
  const { user } = useSession();
  const [page, setPage] = useState<Page>(initial);
  const [loading, setLoading] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [paper, setPaper] = useState<Paper>('paper');
  const [showText, setShowText] = useState(true);
  const [panel, setPanel] = useState<'none' | 'search'>('none');
  const [jump, setJump] = useState(String(initial.page));
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ total: number; hits: Hit[] } | null>(null);
  const [translating, setTranslating] = useState(false);
  const thumbs = useRef<HTMLDivElement>(null);
  const title =
    (locale === 'ar' ? info.book.title.ar : info.book.title.en) ?? info.book.title.ar ?? '';
  const rtlBook = info.language !== 'en';

  const go = useCallback(
    async (n: number) => {
      if (n < 1 || n > info.pages || n === page.page) return;
      setLoading(true);
      try {
        const next = await unwrap(
          browserApi().GET('/v1/pdfs/{id}/pages/{n}', {
            params: { path: { id: info.id, n } },
          }),
        );
        setPage(next);
        setJump(String(n));
        history.replaceState(null, '', `?page=${n}`);
      } catch (e) {
        toast(errorOf(e).message);
      } finally {
        setLoading(false);
      }
    },
    [info.id, info.pages, page.page, toast],
  );

  // Progress and history, like the other readers.
  useEffect(() => {
    void recordReading({
      entity: { type: 'pdf_page', id: page.pageId },
      bookSlug: info.book.slug,
      bookTitle: title,
      href: `/${locale}/pdf/${info.id}?page=${page.page}`,
      label: `${title} · ${t('pdf.pageOf', { n: page.page, total: info.pages })}`,
      position: Math.round((page.page / Math.max(1, info.pages)) * 100),
    }).catch(() => {});
    // Scroll only the strip: scrollIntoView would also scroll the window.
    const strip = thumbs.current;
    const el = strip?.querySelector<HTMLElement>(`[data-page="${page.page}"]`);
    if (strip && el) {
      const a = strip.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      strip.scrollBy({ left: r.left - a.left - (a.width - r.width) / 2, behavior: 'smooth' });
    }
  }, [page.pageId]);

  // Arrow keys turn pages; in a right-to-left book the left arrow goes forward.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]') || e.altKey || e.metaKey) return;
      const forward = rtlBook ? 'ArrowLeft' : 'ArrowRight';
      const back = rtlBook ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === forward) void go(page.page + 1);
      else if (e.key === back) void go(page.page - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, page.page, rtlBook]);

  async function search(e: FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    try {
      setHits(
        await unwrap(
          browserApi().GET('/v1/pdfs/{id}/search', {
            params: { path: { id: info.id }, query: { q: q.trim(), limit: 50 } },
          }),
        ),
      );
    } catch (err) {
      toast(errorOf(err).message);
    }
  }

  async function translate(lang: 'ur' | 'en') {
    setTranslating(true);
    try {
      const r = await unwrap(
        browserApi().POST('/v1/pdfs/{id}/pages/{n}/translate', {
          params: { path: { id: info.id, n: page.page } },
          body: { lang },
        }),
      );
      setPage((p) => ({
        ...p,
        translations: [...p.translations.filter((x) => x.id !== r.translation.id), r.translation],
      }));
    } catch (err) {
      toast(errorOf(err).message);
    } finally {
      setTranslating(false);
    }
  }

  async function cite() {
    const c = page.citation;
    const text = `${c.book}${c.volume ? `, ${t('book.volume')} ${c.volume}` : ''}, ${t('search.page', { n: c.page })}. ${c.url}`;
    try {
      await navigator.clipboard.writeText(text);
      toast(t('pdf.copied'));
    } catch {
      toast(text);
    }
  }

  const langs = (['ur', 'en'] as const).filter((l) => l !== info.language);
  const textDir = rtlBook ? 'rtl' : 'ltr';
  const textLang = info.language ?? 'ar';

  return (
    <div className="pdf-reader" data-paper={paper}>
      <div className="pdf-toolbar" role="toolbar" aria-label={t('pdf.read')}>
        <div className="pdf-toolbar__group">
          <Button
            size="sm"
            variant="ghost"
            icon
            aria-label={t('pdf.prev')}
            disabled={page.page <= 1 || loading}
            onClick={() => void go(page.page - 1)}
          >
            <ChevronLeft className="hl-mirror" size={18} aria-hidden />
          </Button>
          <form
            className="pdf-jump"
            onSubmit={(e) => {
              e.preventDefault();
              void go(Number(jump));
            }}
          >
            <label className="hl-visually-hidden" htmlFor="pdf-jump">
              {t('pdf.goTo')}
            </label>
            <Input
              id="pdf-jump"
              inputMode="numeric"
              value={jump}
              onChange={(e) => setJump(e.target.value.replace(/\D/g, ''))}
              aria-describedby="pdf-count"
            />
            <span id="pdf-count" className="hl-muted">
              / <bdi>{formatNumber(locale, info.pages)}</bdi>
            </span>
          </form>
          <Button
            size="sm"
            variant="ghost"
            icon
            aria-label={t('pdf.next')}
            disabled={page.page >= info.pages || loading}
            onClick={() => void go(page.page + 1)}
          >
            <ChevronRight className="hl-mirror" size={18} aria-hidden />
          </Button>
        </div>
        <div className="pdf-toolbar__group">
          <Button
            size="sm"
            variant="ghost"
            icon
            aria-label={t('pdf.zoomOut')}
            disabled={zoom <= ZOOMS[0]!}
            onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)]!)}
          >
            <ZoomOut size={18} aria-hidden />
          </Button>
          <span className="pdf-zoom" aria-live="polite">
            <bdi>{zoom}%</bdi>
          </span>
          <Button
            size="sm"
            variant="ghost"
            icon
            aria-label={t('pdf.zoomIn')}
            disabled={zoom >= ZOOMS.at(-1)!}
            onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)]!)}
          >
            <ZoomIn size={18} aria-hidden />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon
            aria-label={t('pdf.fit')}
            onClick={() => setZoom(100)}
          >
            <Maximize2 size={16} aria-hidden />
          </Button>
        </div>
        <div className="pdf-toolbar__group">
          <Segmented<Paper>
            label={t('pdf.view')}
            options={[
              { value: 'paper', label: t('pdf.paper') },
              { value: 'sepia', label: t('pdf.sepia') },
              { value: 'night', label: t('pdf.night') },
            ]}
            value={[paper]}
            onChange={(v) => v[0] && setPaper(v[0])}
          />
        </div>
        <div className="pdf-toolbar__group">
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={showText}
            aria-label={t('pdf.text')}
            onClick={() => setShowText((s) => !s)}
          >
            <FileText size={16} aria-hidden /> <span className="pdf-label">{t('pdf.text')}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={panel === 'search'}
            aria-label={t('pdf.search')}
            onClick={() => setPanel((p) => (p === 'search' ? 'none' : 'search'))}
          >
            <Search size={16} aria-hidden /> <span className="pdf-label">{t('pdf.search')}</span>
          </Button>
          <BookmarkButton
            locale={locale}
            entity={{ type: 'pdf_page', id: page.pageId }}
            label={`${title} · ${t('pdf.pageOf', { n: page.page, total: info.pages })}`}
            compact
          />
          <Button size="sm" variant="ghost" aria-label={t('pdf.cite')} onClick={() => void cite()}>
            <Copy size={16} aria-hidden /> <span className="pdf-label">{t('pdf.cite')}</span>
          </Button>
          <a
            className="hl-btn hl-btn--ghost hl-btn--sm"
            href={api(info.fileUrl)}
            download
            aria-label={t('pdf.download')}
          >
            <Download size={16} aria-hidden />{' '}
            <span className="pdf-label">{t('pdf.download')}</span>
          </a>
        </div>
      </div>

      {panel === 'search' ? (
        <section className="pdf-search" aria-label={t('pdf.search')}>
          <form className="pdf-search__form" onSubmit={search} role="search">
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('pdf.search')}
              aria-label={t('pdf.search')}
              dir="auto"
            />
            <Button type="submit" size="sm">
              {t('search.title')}
            </Button>
          </form>
          {hits ? (
            hits.total ? (
              <>
                <p className="hl-muted" aria-live="polite">
                  {t('pdf.searchCount', { n: formatNumber(locale, hits.total) })}
                </p>
                <ol className="pdf-search__hits">
                  {hits.hits.map((h) => (
                    <li key={h.page}>
                      <button type="button" onClick={() => void go(h.page)}>
                        <span className="pdf-search__page">
                          {t('search.page', { n: formatNumber(locale, h.page) })}
                        </span>
                        <span dir={textDir} lang={textLang} className="pdf-search__snippet">
                          <Highlight text={h.snippet} start={MARK_START} end={MARK_END} />
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="hl-muted" aria-live="polite">
                {t('pdf.searchNone')}
              </p>
            )
          ) : null}
        </section>
      ) : null}

      <div className={`pdf-body${showText ? ' pdf-body--text' : ''}`} aria-busy={loading}>
        <figure className="pdf-page">
          <div className="pdf-page__scroll">
            <img
              key={page.imageUrl}
              src={api(page.imageUrl)}
              alt={t('pdf.imageAlt', { n: page.page, title })}
              // The page is the reader's main content: fetch it ahead of scripts and thumbnails.
              fetchPriority="high"
              style={{ width: `${zoom}%` }}
              data-testid="pdf-page-image"
            />
          </div>
          <figcaption className="hl-muted">
            {t('pdf.pageOf', {
              n: formatNumber(locale, page.page),
              total: formatNumber(locale, info.pages),
            })}
          </figcaption>
        </figure>

        {showText ? (
          <section className="pdf-text" aria-label={t('pdf.text')}>
            <div className="pdf-text__head">
              <TranslationBadge
                kind={BADGE_KIND[page.badge]}
                label={t(`pdf.badge.${page.badge}`)}
              />
              {page.confidence != null && page.badge === 'ocr-unreviewed' ? (
                <span className="hl-muted">
                  {t('pdf.confidence', {
                    n: formatNumber(locale, Math.round(page.confidence * 100)),
                  })}
                </span>
              ) : null}
            </div>
            {page.text ? (
              <p className="pdf-text__body" dir={textDir} lang={textLang} data-testid="pdf-text">
                {page.text}
              </p>
            ) : (
              <p className="hl-muted">{t('pdf.noText')}</p>
            )}
            {page.doubtfulLines.length ? (
              <details className="pdf-doubt">
                <summary>{t('pdf.doubtful')}</summary>
                <ul dir={textDir} lang={textLang}>
                  {page.doubtfulLines.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </details>
            ) : null}

            {page.translations.map((tr) => (
              <div
                key={tr.id}
                className="pdf-translation"
                data-testid={`pdf-translation-${tr.lang}`}
              >
                <div className="pdf-text__head">
                  <strong>{t(`lang.${tr.lang as 'ur' | 'en'}`)}</strong>
                  <TranslationBadge
                    kind={
                      tr.origin === 'machine'
                        ? tr.reviewStatus === 'approved'
                          ? 'machine_approved'
                          : 'machine_pending'
                        : (tr.origin as 'published' | 'community')
                    }
                    label={t(
                      `tr.${tr.origin === 'machine' ? (tr.reviewStatus === 'approved' ? 'machine_approved' : 'machine_pending') : (tr.origin as 'published' | 'community')}`,
                    )}
                  />
                </div>
                <p
                  className={`pdf-text__body${tr.lang === 'ur' ? ' hl-ur' : ''}`}
                  dir={tr.lang === 'en' ? 'ltr' : 'rtl'}
                  lang={tr.lang}
                >
                  {tr.text}
                </p>
              </div>
            ))}
            {page.text ? (
              <div className="pdf-translate">
                {user ? (
                  langs
                    .filter((l) => !page.translations.some((x) => x.lang === l))
                    .map((l) => (
                      <Button
                        key={l}
                        size="sm"
                        variant="secondary"
                        loading={translating}
                        onClick={() => void translate(l)}
                      >
                        <Languages size={16} aria-hidden /> {t('pdf.translate')} · {t(`lang.${l}`)}
                      </Button>
                    ))
                ) : (
                  <p className="hl-muted">
                    <Link
                      href={`/${locale}/signin?next=${encodeURIComponent(`/${locale}/pdf/${info.id}?page=${page.page}`)}`}
                    >
                      {t('pdf.signInToTranslate')}
                    </Link>
                  </p>
                )}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>

      <nav className="pdf-thumbs" aria-label={t('pdf.thumbs')} ref={thumbs}>
        {Array.from({ length: info.pages }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            data-page={n}
            aria-current={n === page.page ? 'page' : undefined}
            aria-label={t('pdf.pageOf', { n, total: info.pages })}
            onClick={() => void go(n)}
          >
            <img src={api(`/v1/pdfs/${info.id}/pages/${n}/thumb`)} alt="" loading="lazy" />
            <span>
              <bdi>{formatNumber(locale, n)}</bdi>
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
}
