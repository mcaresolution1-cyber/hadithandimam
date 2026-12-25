import type { MetadataRoute } from 'next';
import { LOCALES, appName, isLocale, isRtl, translator } from '@hl/shared';

export const dynamic = 'force-static';
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

/** One manifest per locale, so an installed app opens in its reader's language and direction. */
export async function GET(_req: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: l } = await params;
  const locale = isLocale(l) ? l : 'en';
  const t = translator(locale);
  const icons: MetadataRoute.Manifest['icons'] = [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ];
  const manifest: MetadataRoute.Manifest = {
    id: `/${locale}`,
    name: appName(),
    short_name: appName(),
    description: t('app.tagline'),
    lang: locale,
    dir: isRtl(locale) ? 'rtl' : 'ltr',
    start_url: `/${locale}?source=pwa`,
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#FAF7F0',
    theme_color: '#FAF7F0',
    categories: ['books', 'education', 'lifestyle'],
    icons,
    shortcuts: [
      // Long-press shortcuts on the home-screen icon (Android shows up to four).
      { name: t('prayer.title'), url: `/${locale}/prayer`, icons: [icons[0]!] },
      { name: t('tasbih.title'), url: `/${locale}/tasbih`, icons: [icons[0]!] },
      { name: t('nav.search'), url: `/${locale}/search`, icons: [icons[0]!] },
      { name: t('nav.library'), url: `/${locale}/library`, icons: [icons[0]!] },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: {
      'content-type': 'application/manifest+json',
      'cache-control': 'public, max-age=3600',
    },
  });
}
