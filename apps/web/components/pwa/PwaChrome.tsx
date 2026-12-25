'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { Button } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'hl:install-dismissed';
const DISMISS_DAYS = 30;
const standalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

function dismissedRecently() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/**
 * App-wide PWA pieces: service worker registration and update prompt, offline banner, install
 * prompt (Chrome's event, or instructions on iOS), and pull-to-refresh in the installed app.
 */
export function PwaChrome({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const toast = useToast();
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);

  // Service worker (production builds only; `next dev` has none).
  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
    // Reload only after the reader chose "Reload". The first install also changes the controller
    // (clientsClaim), and that must not reload the page under them.
    const onController = () => {
      if (sessionStorage.getItem('hl:sw-update') !== '1') return;
      sessionStorage.removeItem('hl:sw-update');
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onController);
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).then((reg) => {
      const track = (w: ServiceWorker | null) => {
        if (!w) return;
        w.addEventListener('statechange', () => {
          // A new worker is installed while an old one controls the page: offer a reload.
          if (w.state === 'installed' && navigator.serviceWorker.controller) setWaiting(w);
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
      track(reg.installing);
      reg.addEventListener('updatefound', () => track(reg.installing));
    });
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onController);
  }, []);

  // Connection state.
  useEffect(() => {
    setOffline(!navigator.onLine);
    const off = () => setOffline(true);
    const on = () => {
      setOffline(false);
      toast(t('offline.backOnline'));
    };
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => {
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
    };
  }, [toast, t]);

  // Install prompt.
  useEffect(() => {
    if (standalone() || dismissedRecently()) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua))
      setIosHint(true);
    const installed = () => setInstall(null);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* storage unavailable: the prompt simply shows again next time */
    }
    setInstall(null);
    setIosHint(false);
  };

  return (
    <>
      <PullToRefresh
        label={{ pull: t('offline.pull'), release: t('offline.release') }}
        onRefresh={() => {
          router.refresh();
          window.dispatchEvent(new Event('hl:outbox')); // also sync personal data
        }}
      />
      {offline && (
        <div className="pwa-offline" role="status">
          <strong>{t('offline.title')}</strong> · {t('offline.body')}{' '}
          <Link href={`/${locale}/me/downloads`}>{t('me.downloads')}</Link>
        </div>
      )}
      {waiting && (
        <div className="pwa-card" role="status">
          <span>{t('offline.newVersion')}</span>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              try {
                sessionStorage.setItem('hl:sw-update', '1');
              } catch {
                /* without storage the new version applies on the next visit */
              }
              waiting.postMessage({ type: 'SKIP_WAITING' });
            }}
          >
            {t('offline.reload')}
          </Button>
        </div>
      )}
      {!waiting && (install || iosHint) && (
        <div className="pwa-card" role="dialog" aria-label={t('offline.install')}>
          <img src="/icons/icon-192.png" alt="" width={40} height={40} className="pwa-card__icon" />
          <div className="pwa-card__text">
            <strong>{t('offline.install')}</strong>
            <span>{install ? t('offline.installBody') : t('offline.ios')}</span>
          </div>
          {install && (
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                await install.prompt();
                const { outcome } = await install.userChoice;
                if (outcome === 'dismissed') dismiss();
                setInstall(null);
              }}
            >
              {t('offline.install')}
            </Button>
          )}
          <Button size="sm" icon variant="ghost" aria-label={t('offline.notNow')} onClick={dismiss}>
            <X size={18} strokeWidth={1.5} aria-hidden />
          </Button>
        </div>
      )}
    </>
  );
}

const THRESHOLD = 72;

/** Pull-to-refresh, only in the installed app (browsers already have their own). */
function PullToRefresh({
  onRefresh,
  label,
}: {
  onRefresh: () => void;
  label: { pull: string; release: string };
}) {
  const [pull, setPull] = useState(0);
  const start = useRef<{ y: number; x: number } | null>(null);
  useEffect(() => {
    if (!standalone() || !window.matchMedia('(pointer: coarse)').matches) return;
    const down = (e: TouchEvent) => {
      const el = e.target as Element | null;
      if (window.scrollY > 0 || e.touches.length !== 1) return;
      if (
        el?.closest(
          'input, textarea, select, [contenteditable], dialog, [role=dialog], [data-no-ptr]',
        )
      )
        return;
      start.current = { y: e.touches[0]!.clientY, x: e.touches[0]!.clientX };
    };
    const move = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0]!.clientY - start.current.y;
      const dx = Math.abs(e.touches[0]!.clientX - start.current.x);
      if (dx > dy || dy <= 0) {
        // Horizontal swipes belong to the reader's chapter navigation.
        if (dx > 24) start.current = null;
        setPull(0);
        return;
      }
      setPull(Math.min(dy * 0.5, THRESHOLD * 1.5));
    };
    const up = () => {
      if (start.current && pull >= THRESHOLD) onRefresh();
      start.current = null;
      setPull(0);
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up);
    window.addEventListener('touchcancel', up);
    return () => {
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', up);
    };
  }, [pull, onRefresh]);
  if (pull <= 4) return null;
  return (
    <div className="pwa-ptr" style={{ transform: `translateY(${pull}px)` }} aria-hidden>
      <span className={pull >= THRESHOLD ? 'pwa-ptr__ready' : undefined}>
        {pull >= THRESHOLD ? label.release : label.pull}
      </span>
    </div>
  );
}
