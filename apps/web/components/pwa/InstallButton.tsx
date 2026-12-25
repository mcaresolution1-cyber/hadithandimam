'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Download, X } from 'lucide-react';
import { translator, type Locale } from '@hl/shared';
import {
  installEvent,
  installPlatform,
  isStandalone,
  promptInstall,
  subscribeInstall,
  wasInstalled,
  type InstallPlatform,
} from '@/lib/install';

/**
 * "Get app" in the top bar (phones) and the sidebar (desktop). Where the browser allows it
 * (Chrome, Edge, Samsung Internet) one tap opens the browser's own install dialog, which asks and
 * then puts the icon on the home screen or desktop. Safari has no such dialog: there the button
 * shows the two steps. Hidden inside the installed app.
 */
export function InstallButton({ locale, variant }: { locale: Locale; variant: 'bar' | 'side' }) {
  const t = translator(locale);
  const event = useSyncExternalStore(subscribeInstall, installEvent, () => null);
  const done = useSyncExternalStore(subscribeInstall, wasInstalled, () => false);
  const [env, setEnv] = useState<{ standalone: boolean; platform: InstallPlatform } | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setEnv({ standalone: isStandalone(), platform: installPlatform() }), []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (!env || env.standalone || done) return null;

  return (
    <div className={`install-btn install-btn--${variant}`} ref={box}>
      <button
        type="button"
        className={variant === 'bar' ? 'install-btn__bar' : 'hl-navitem'}
        aria-expanded={event ? undefined : open}
        aria-haspopup={event ? undefined : 'dialog'}
        data-testid={`get-app-${variant}`}
        onClick={async () => {
          if (event) await promptInstall();
          else setOpen((o) => !o);
        }}
      >
        <Download size={variant === 'bar' ? 18 : 22} strokeWidth={1.5} aria-hidden />
        <span>{t('install.get')}</span>
      </button>
      {open && !event ? (
        <div className="install-pop" role="dialog" aria-label={t('offline.install')}>
          <img src="/icons/icon-192.png" alt="" width={40} height={40} />
          <div>
            <strong>{t('offline.install')}</strong>
            <p>{t(`install.how.${env.platform}`)}</p>
          </div>
          <button
            type="button"
            className="install-pop__close"
            aria-label={t('common.close')}
            onClick={() => setOpen(false)}
          >
            <X size={18} strokeWidth={1.5} aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
