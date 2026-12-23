'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ListTree } from 'lucide-react';
import { translator, type Locale } from '@hl/shared';
import { ReaderControls } from '@/components/ReaderControls';
import { JumpDrawer } from './JumpDrawer';

export interface Crumb {
  label: string;
  lang?: string;
  /** A link; crumbs without one open the contents drawer. */
  href?: string;
}

/**
 * The reader's sticky bar: back, a breadcrumb whose parts open the contents drawer, a position
 * ("Hadith 3 of 12"), the contents and "Aa" buttons, and a thin progress bar. It hides while the
 * reader scrolls down and comes back on the way up. With `rememberKey`, the scroll position is
 * kept per chapter and restored on return.
 */
export function ReaderBar({
  locale,
  crumbs,
  status,
  progress,
  backHref,
  book,
  rememberKey,
  prev,
  next,
}: {
  locale: Locale;
  crumbs: Crumb[];
  status?: string;
  /** 0–1. Without it, the bar shows how far the page has been scrolled. */
  progress?: number;
  backHref: string;
  book: { slug: string; volume: number; chapterId: number | null };
  rememberKey?: string;
  /** Previous and next chapter, for the phone toolbar. */
  prev?: string | null;
  next?: string | null;
}) {
  const t = translator(locale);
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(0);
  const [jump, setJump] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    const key = rememberKey ? `hl:scroll:${rememberKey}` : null;
    if (key && !location.hash) {
      const y = Number(localStorage.getItem(key));
      if (y > 0) requestAnimationFrame(() => window.scrollTo({ top: y }));
    }
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(max > 0 ? Math.min(1, y / max) : 1);
      if (Math.abs(y - last.current) > 8) {
        setHidden(y > last.current && y > 160);
        last.current = y;
      }
      if (key) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => localStorage.setItem(key, String(Math.round(y))), 250);
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(saveTimer);
    };
  }, [rememberKey]);

  // Immersive reading: a tap on the page (not on a link, a control, or Arabic text, which opens
  // the dictionary) hides the bars; the next tap brings them back.
  useEffect(() => {
    const html = document.documentElement;
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest('#main')) return;
      if (
        el.closest(
          'a, button, input, select, textarea, summary, label, [role="button"], [role="dialog"], [lang="ar"], .hl-ar, .reader-bar, .reader-toolbar',
        )
      )
        return;
      if (window.getSelection()?.toString()) return;
      if (html.hasAttribute('data-immersive')) html.removeAttribute('data-immersive');
      else html.setAttribute('data-immersive', '');
    };
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      html.removeAttribute('data-immersive');
    };
  }, []);

  const value = progress ?? scrolled;
  return (
    <>
      <div className="reader-bar" data-hidden={hidden || undefined}>
        <div className="reader-bar__row">
          <Link
            href={backHref}
            className="hl-btn hl-btn--ghost hl-btn--icon"
            aria-label={t('common.back')}
            onClick={(e) => {
              // Back where the reader came from, when that is in this app.
              if (window.history.length > 1 && document.referrer.startsWith(location.origin)) {
                e.preventDefault();
                router.back();
              }
            }}
          >
            <ArrowLeft size={20} strokeWidth={1.5} aria-hidden className="hl-mirror" />
          </Link>
          <nav className="reader-bar__crumbs" aria-label={t('book.contents')}>
            {crumbs.map((c, i) => (
              <span key={i} className="reader-bar__crumb">
                {i > 0 ? (
                  <span aria-hidden className="hl-muted">
                    ›
                  </span>
                ) : null}
                {c.href ? (
                  <Link href={c.href} lang={c.lang}>
                    {c.label}
                  </Link>
                ) : (
                  <button type="button" lang={c.lang} onClick={() => setJump(true)}>
                    {c.label}
                  </button>
                )}
              </span>
            ))}
          </nav>
          {status ? <span className="reader-bar__status">{status}</span> : null}
          <span className="reader-bar__tools">
            <button
              type="button"
              className="hl-btn hl-btn--ghost hl-btn--icon"
              aria-label={t('book.contents')}
              onClick={() => setJump(true)}
            >
              <ListTree size={20} strokeWidth={1.5} aria-hidden />
            </button>
            <ReaderControls locale={locale} />
          </span>
        </div>
        <div
          className="reader-bar__progress"
          role="progressbar"
          aria-label={t('reader.progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(value * 100)}
        >
          <span style={{ inlineSize: `${value * 100}%` }} />
        </div>
      </div>
      <nav className="reader-toolbar" aria-label={t('reader.tools')}>
        {prev ? (
          <Link
            href={prev}
            rel="prev"
            className="hl-btn hl-btn--ghost hl-btn--icon"
            aria-label={t('common.prev')}
          >
            <ChevronLeft size={22} strokeWidth={1.5} aria-hidden className="hl-mirror" />
          </Link>
        ) : (
          <span className="reader-toolbar__gap" />
        )}
        <button
          type="button"
          className="hl-btn hl-btn--ghost hl-btn--icon"
          aria-label={t('book.contents')}
          onClick={() => setJump(true)}
        >
          <ListTree size={22} strokeWidth={1.5} aria-hidden />
        </button>
        <ReaderControls locale={locale} />
        {next ? (
          <Link
            href={next}
            rel="next"
            className="hl-btn hl-btn--ghost hl-btn--icon"
            aria-label={t('common.next')}
          >
            <ChevronRight size={22} strokeWidth={1.5} aria-hidden className="hl-mirror" />
          </Link>
        ) : (
          <span className="reader-toolbar__gap" />
        )}
      </nav>
      <JumpDrawer
        open={jump}
        onClose={() => setJump(false)}
        locale={locale}
        bookSlug={book.slug}
        volume={book.volume}
        chapterId={book.chapterId}
      />
    </>
  );
}
