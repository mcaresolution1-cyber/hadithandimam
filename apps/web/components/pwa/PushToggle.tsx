'use client';

import { useEffect, useState } from 'react';
import { unwrap } from '@hl/api-client';
import { Button } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useSession } from '../Session';

type State = 'loading' | 'unsupported' | 'blocked' | 'off' | 'on' | 'unavailable';

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Turns web push on or off for this device (signed-in readers only). */
export function PushToggle({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user } = useSession();
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    ) {
      setState('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setState('blocked');
      return;
    }
    void navigator.serviceWorker.getRegistration().then(async (reg) => {
      if (!reg) return setState('unavailable');
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? 'on' : 'off');
    });
  }, []);

  if (!user) return <p className="hl-muted">{t('offline.notifyNeedsAccount')}</p>;
  if (state === 'loading') return null;
  if (state === 'unsupported' || state === 'unavailable')
    return <p className="hl-muted">{t('offline.notifyUnsupported')}</p>;
  if (state === 'blocked') return <p className="hl-muted">{t('offline.notifyBlocked')}</p>;

  const api = browserApi();
  const turnOn = async () => {
    const { publicKey } = await unwrap(api.GET('/v1/push/key'));
    if (!publicKey) return setState('unavailable');
    if ((await Notification.requestPermission()) !== 'granted') return setState('blocked');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    });
    const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    await unwrap(api.POST('/v1/me/push', { body: { endpoint: j.endpoint, keys: j.keys } }));
    setState('on');
  };
  const turnOff = async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await unwrap(api.DELETE('/v1/me/push', { body: { endpoint: sub.endpoint } }));
      await sub.unsubscribe();
    }
    setState('off');
  };
  return (
    <Button
      loading={busy}
      variant={state === 'on' ? 'secondary' : 'primary'}
      onClick={async () => {
        setBusy(true);
        try {
          await (state === 'on' ? turnOff() : turnOn());
        } catch {
          setState('unavailable');
        } finally {
          setBusy(false);
        }
      }}
    >
      {state === 'on' ? t('offline.notifyOff') : t('offline.notifyOn')}
    </Button>
  );
}
