import type { Metadata, Viewport } from 'next';
import { Suspense, type ReactNode } from 'react';
import '@fontsource/amiri/400.css';
import '@fontsource/amiri/700.css';
import '@fontsource/amiri-quran/400.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/noto-nastaliq-urdu/400.css';
import '@fontsource/noto-naskh-arabic/400.css';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/source-serif-4/index.css';
import '@hl/ui/styles.css';
import './app.css';
import { LOCALES, appName } from '@hl/shared';
import { ToastProvider } from '@hl/ui/client';
import { Nav } from '@/components/Nav';
import { IsnadOpener, PrefsProvider } from '@/components/Prefs';
import { DictionaryTap } from '@/components/dictionary/DictionaryTap';
import { SessionProvider } from '@/components/Session';
import { AudioProvider } from '@/components/audio/AudioProvider';
import { MiniPlayer } from '@/components/audio/Player';
import { NavProgress } from '@/components/NavProgress';
import { AlertScheduler } from '@/components/worship/Alerts';
import { SettingsSync } from '@/components/SettingsSync';
import { PwaChrome } from '@/components/pwa/PwaChrome';
import { i18n, localeFrom } from '@/lib/i18n';
import { getPrefs, htmlPrefs } from '@/lib/prefs';

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFrom(params);
  const site = process.env.WEB_URL ?? 'http://localhost:3000';
  return {
    metadataBase: new URL(site),
    title: { default: appName(), template: `%s · ${appName()}` },
    description: i18n(locale).t('app.tagline'),
    applicationName: appName(),
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])) },
    manifest: `/${locale}/manifest.webmanifest`,
    icons: {
      icon: [
        { url: '/icons/icon.svg', type: 'image/svg+xml' },
        { url: '/icons/icon-192.png', sizes: '192x192' },
      ],
      apple: '/icons/apple-touch-icon.png',
    },
    appleWebApp: { capable: true, title: appName(), statusBarStyle: 'default' },
    formatDetection: { telephone: false },
  };
}

const PAPER = { light: '#FAF7F0', sepia: '#F3E9D8', dark: '#0B1020' } as const;

/** The browser bar takes the paper colour of the reader's theme (light by default; dark is an option). */
export async function generateViewport(): Promise<Viewport> {
  const { theme } = await getPrefs();
  return {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    themeColor:
      theme === 'auto'
        ? [
            { media: '(prefers-color-scheme: light)', color: PAPER.light },
            { media: '(prefers-color-scheme: dark)', color: PAPER.dark },
          ]
        : PAPER[theme],
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await localeFrom(params);
  const { t, dir } = i18n(locale);
  const prefs = await getPrefs();
  return (
    <html lang={locale} dir={dir} {...htmlPrefs(prefs)} suppressHydrationWarning>
      <body>
        <a className="hl-skip-link" href="#main">
          {t('nav.skip')}
        </a>
        <PrefsProvider initial={prefs}>
          <ToastProvider>
            <SessionProvider locale={locale}>
              <AudioProvider>
                <SettingsSync />
                <PwaChrome locale={locale} />
                <Suspense fallback={null}>
                  <NavProgress />
                </Suspense>
                <div className="hl-shell">
                  <Nav locale={locale} />
                  <main id="main" className="hl-main" data-dict>
                    {children}
                  </main>
                  <DictionaryTap locale={locale} />
                  <MiniPlayer locale={locale} />
                  <AlertScheduler locale={locale} />
                  <IsnadOpener />
                </div>
              </AudioProvider>
            </SessionProvider>
          </ToastProvider>
        </PrefsProvider>
      </body>
    </html>
  );
}
