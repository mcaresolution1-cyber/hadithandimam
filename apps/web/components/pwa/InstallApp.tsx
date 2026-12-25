'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, Card } from '@hl/ui';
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
 * "Install app" on the Me tab: puts the web app on the home screen or desktop as an icon. One tap
 * where the browser offers it; otherwise the steps for this phone or browser. Hidden inside the
 * installed app.
 */
export function InstallApp({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const event = useSyncExternalStore(subscribeInstall, installEvent, () => null);
  const done = useSyncExternalStore(subscribeInstall, wasInstalled, () => false);
  const [env, setEnv] = useState<{ standalone: boolean; platform: InstallPlatform } | null>(null);
  const [steps, setSteps] = useState(false);
  useEffect(() => setEnv({ standalone: isStandalone(), platform: installPlatform() }), []);
  if (!env || env.standalone) return null;

  const how = t(`install.how.${env.platform}`);
  return (
    <section className="section">
      <Card>
        <div className="install-app" data-testid="install-app">
          <img
            src="/icons/icon-192.png"
            alt=""
            width={48}
            height={48}
            className="install-app__icon"
          />
          <div className="install-app__text">
            <strong>{done ? t('install.done') : t('offline.install')}</strong>
            <span className="hl-muted">{t('install.body')}</span>
          </div>
          {!done ? (
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                if (event) await promptInstall();
                else setSteps((s) => !s);
              }}
              aria-expanded={event ? undefined : steps}
            >
              {t('install.cta')}
            </Button>
          ) : null}
        </div>
        {steps && !event && !done ? (
          <p className="install-app__how" role="status">
            {how}
          </p>
        ) : null}
      </Card>
    </section>
  );
}
