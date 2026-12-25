'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Swipe and arrow-key navigation between hadith, chapters and pages. In RTL the direction is
 * mirrored: swiping right goes forward, like turning the page of an Arabic book.
 */
export function SwipeNav({ prev, next }: { prev?: string | null; next?: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const rtl = document.documentElement.dir === 'rtl';
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    const go = (forward: boolean) => {
      const href = forward ? next : prev;
      if (!href) return;
      // Offline, a client-side navigation cannot fetch its data and Next would reload the page;
      // a document navigation lets the service worker answer from the cache or a download.
      if (navigator.onLine) router.push(href);
      else window.location.assign(href);
    };
    const onStart = (e: TouchEvent) => {
      x0 = e.touches[0]!.clientX;
      y0 = e.touches[0]!.clientY;
      t0 = Date.now();
    };
    const onEnd = (e: TouchEvent) => {
      if (window.getSelection()?.toString()) return; // long-press selection, not a swipe
      const dx = e.changedTouches[0]!.clientX - x0;
      const dy = e.changedTouches[0]!.clientY - y0;
      // Ignore edge swipes (browser back) and mostly-vertical scrolls.
      if (x0 < 24 || x0 > window.innerWidth - 24) return;
      if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6 || Date.now() - t0 > 600) return;
      go(rtl ? dx > 0 : dx < 0);
    };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        el.closest('input, textarea, select, [contenteditable], [role="dialog"]') ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      if (e.key === 'ArrowRight') go(!rtl);
      if (e.key === 'ArrowLeft') go(rtl);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('keydown', onKey);
    if (next && navigator.onLine) router.prefetch(next);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('keydown', onKey);
    };
  }, [prev, next, router]);
  return null;
}
