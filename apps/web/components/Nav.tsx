'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, HandHeart, Search, Settings, Shield, Sunrise, User } from 'lucide-react';
import { BottomNav, Rosette, Sidebar, type NavItem } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { useSession } from './Session';
import { LanguageSwitcher } from './nav/LanguageSwitcher';
import { InstallButton } from './pwa/InstallButton';

const icon = { size: 22, strokeWidth: 1.5, 'aria-hidden': true } as const;

/** Routes that belong to each of the five tabs; the first one is the tab's own page. */
export const TABS = {
  today: ['', '/prayer', '/qibla', '/calendar', '/tasbih', '/welcome'],
  library: ['/library', '/book', '/hadith', '/narrator', '/pdfs', '/pdf', '/sources', '/requests'],
  worship: ['/quran', '/duas', '/amaal', '/pilgrimage', '/sleep'],
  search: ['/search', '/ask', '/dictionary'],
  me: ['/me', '/settings', '/explore', '/admin'],
} as const;
export type Tab = keyof typeof TABS;

/** The tab a path belongs to; Today when nothing else matches. */
export function tabOf(path: string, base: string): Tab {
  const rest = path.slice(base.length) || '';
  for (const [tab, prefixes] of Object.entries(TABS) as [Tab, readonly string[]][]) {
    for (const p of prefixes) {
      if (p === '' ? rest === '' || rest === '/' : rest === p || rest.startsWith(`${p}/`))
        return tab;
    }
  }
  return 'today';
}

/**
 * Five fixed tabs (Today, Library, Worship, Search, Me) in the sidebar on desktop and the bottom
 * bar on phones; every other screen sits inside one of them, so the bar never changes. On phones
 * a slim top bar holds the brand and the language switch. Rendered once in the locale layout, so
 * it stays mounted while pages change.
 */
export function Nav({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const path = usePathname() ?? '';
  const { user } = useSession();
  const isAdmin = user?.role === 'admin' || user?.role === 'reviewer';
  const base = `/${locale}`;
  const current = tabOf(path, base);
  const item = (tab: Tab, label: string, el: React.ReactNode): NavItem => ({
    href: `${base}${TABS[tab][0]}`,
    label,
    icon: el,
    current: current === tab,
  });
  const tabs = [
    item('today', t('nav.today'), <Sunrise {...icon} />),
    item('library', t('nav.library'), <BookOpen {...icon} />),
    item('worship', t('nav.worship'), <HandHeart {...icon} />),
    item('search', t('nav.search'), <Search {...icon} />),
    item('me', t('nav.me'), <User {...icon} />),
  ];
  const settingsHref = `${base}/settings`;
  const settingsCurrent = path.startsWith(settingsHref) || path.startsWith(`${base}/me/settings`);
  const adminHref = `${base}/admin`;

  return (
    <>
      <header className="app-topbar">
        <Link href={base} className="app-topbar__brand" aria-label={t('nav.home')}>
          <Rosette width={28} height={28} style={{ opacity: 1 }} />
        </Link>
        <InstallButton locale={locale} variant="bar" />
        <LanguageSwitcher locale={locale} label={t('nav.language')} compact />
      </header>
      <Sidebar
        label={t('nav.main')}
        brandHref={base}
        items={tabs}
        footer={
          <>
            {isAdmin ? (
              <Link
                href={adminHref}
                className="hl-navitem"
                aria-current={path.startsWith(adminHref) ? 'page' : undefined}
              >
                <Shield {...icon} />
                <span>{t('nav.admin')}</span>
              </Link>
            ) : null}
            <Link
              href={settingsHref}
              className="hl-navitem"
              aria-current={settingsCurrent ? 'page' : undefined}
            >
              <Settings {...icon} />
              <span>{t('nav.settings')}</span>
            </Link>
            <InstallButton locale={locale} variant="side" />
            <LanguageSwitcher locale={locale} label={t('nav.language')} />
          </>
        }
      />
      <BottomNav label={t('nav.main')} items={tabs} />
    </>
  );
}
