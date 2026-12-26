'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Headphones, ListTree, Pause } from 'lucide-react';
import { translator, type Locale } from '@hl/shared';
import { ReaderControls } from '@/components/ReaderControls';
import { useAudio, type AudioItem } from '@/components/audio/AudioProvider';
import { useSession } from '@/components/Session';
import { useServerVoice } from '@/lib/server-voice';

const ic = { size: 20, strokeWidth: 1.5, 'aria-hidden': true } as const;

/**
 * Reading mode for a reader screen. While it is mounted the five-tab bar is hidden (like a book
 * app), scrolling down more than 40px or a tap on the text glides the bars away, scrolling up or
 * another tap brings them back, and a 2px gold line along the top shows how far the reader is.
 */
function useReadingMode(progress?: number) {
  const [scrolled, setScrolled] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-reader', '');
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(max > 0 ? Math.min(1, y / max) : 1);
      const d = y - last.current;
      if (Math.abs(d) < 12) return;
      if (d > 0 && y > 40) html.setAttribute('data-immersive', '');
      else if (d < 0) html.removeAttribute('data-immersive');
      last.current = y;
    };
    // A tap on the page (not on a link, a control, or Arabic text, which opens the dictionary)
    // hides the bars; the next tap brings them back.
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest('#main')) return;
      if (
        el.closest(
          'a, button, input, select, textarea, summary, label, [role="button"], [role="dialog"], [role="slider"], [lang="ar"], .hl-ar, .reader-bar, .reader-toolbar',
        )
      )
        return;
      if (window.getSelection()?.toString()) return;
      if (html.hasAttribute('data-immersive')) html.removeAttribute('data-immersive');
      else html.setAttribute('data-immersive', '');
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onClick);
      html.removeAttribute('data-reader');
      html.removeAttribute('data-immersive');
    };
  }, []);
  return progress ?? scrolled;
}

/**
 * The floating frosted pill on reader screens: previous, contents, listen, text settings (Aa)
 * and next, each with a small label, in thumb reach.
 */
export function ReadingPill({
  locale,
  prev,
  next,
  indexHref,
  onIndex,
  listen,
  quran = false,
  progress,
}: {
  locale: Locale;
  prev?: string | null;
  next?: string | null;
  /** Contents as a page (Quran, duas) or as a drawer (books). */
  indexHref?: string;
  onIndex?: () => void;
  /** What Listen plays: the first passage on the page, continuing through the rest. */
  listen?: AudioItem | null;
  quran?: boolean;
  /** 0–1 when the page knows better than the scroll position (hadith n of m). */
  progress?: number;
}) {
  const t = translator(locale);
  const value = useReadingMode(progress);
  const a = useAudio();
  const voice = useServerVoice();
  // Duas, hadith and books are read by the server voice; show Listen only when it works.
  // The Quran is recited from recordings, so its Listen never depends on it.
  const showListen = !listen || listen.entity === 'ayah' || voice === true || !!a.item;
  const { user } = useSession();
  const current = !!listen && a.item?.entity === listen.entity && a.item.id === listen.id;
  const anyPlaying = a.playing && !!a.item;
  return (
    <>
      <div
        className="read-progress"
        // Decorative: the reader bar carries the accessible progress.
        aria-hidden
      >
        <span style={{ transform: `scaleX(${value})` }} />
      </div>
      <nav className="reader-toolbar reading-pill" aria-label={t('reader.tools')}>
        {prev ? (
          <Link href={prev} rel="prev" className="pill-act" aria-label={t('common.prev')}>
            <ChevronLeft {...ic} className="hl-mirror" />
            <span>{t('pill.prev')}</span>
          </Link>
        ) : (
          <span className="pill-act" aria-disabled>
            <ChevronLeft {...ic} className="hl-mirror" />
            <span>{t('pill.prev')}</span>
          </span>
        )}
        {indexHref ? (
          <Link href={indexHref} className="pill-act" aria-label={t('book.contents')}>
            <ListTree {...ic} />
            <span>{t('pill.index')}</span>
          </Link>
        ) : (
          <button
            type="button"
            className="pill-act"
            aria-label={t('book.contents')}
            onClick={onIndex}
          >
            <ListTree {...ic} />
            <span>{t('pill.index')}</span>
          </button>
        )}
        {showListen ? (
          <button
            type="button"
            className="pill-act pill-act--listen"
            aria-pressed={(current || (!listen && anyPlaying)) && a.playing}
            aria-label={a.playing && (current || !listen) ? t('audio.pause') : t('audio.listen')}
            disabled={!listen && !a.item}
            onClick={() => {
              if (!listen || current) return a.item ? a.toggle() : undefined;
              void a.play(listen, {
                signedIn: !!user,
                hrefFor: (id) => `/${locale}/hadith/${id}`,
              });
            }}
          >
            {a.playing && (current || !listen) ? <Pause {...ic} /> : <Headphones {...ic} />}
            <span>{t('pill.listen')}</span>
          </button>
        ) : null}
        <ReaderControls locale={locale} quran={quran} variant="pill" />
        {next ? (
          <Link href={next} rel="next" className="pill-act" aria-label={t('common.next')}>
            <ChevronRight {...ic} className="hl-mirror" />
            <span>{t('pill.next')}</span>
          </Link>
        ) : (
          <span className="pill-act" aria-disabled>
            <ChevronRight {...ic} className="hl-mirror" />
            <span>{t('pill.next')}</span>
          </span>
        )}
      </nav>
    </>
  );
}
