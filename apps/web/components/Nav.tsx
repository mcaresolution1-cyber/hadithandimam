'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  Bookmark,
  Compass,
  Home,
  MessageCircleQuestion,
  Search,
  Settings,
  Shield,
  User,
  BookText,
} from 'lucide-react';
import { BottomNav, Rosette, Sidebar, type NavItem } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { useSession } from './Session';
import { LanguageSwitcher } from './nav/LanguageSwitcher';

const icon = { size: 22, strokeWidth: 1.5, 'aria-hidden': true } as const;

/**
 * Sidebar on desktop (with language, settings and admin at the foot), and on mobile a slim top
 * bar (brand, language, explore, settings) over the five-item bottom bar. Rendered once in the
 * locale layout, so it stays mounted while pages change.
 */
export function Nav({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const path = usePathname() ?? '';
  const { user } = useSession();
  const isAdmin = user?.role === 'admin' || user?.role === 'reviewer';
  const base = `/${locale}`;
  const item = (href: string, label: string, el: React.ReactNode): NavItem => ({
    href: `${base}${href}`,
    label,
    icon: el,
    current: href === '' ? path === base : path.startsWith(`${base}${href}`),
  });
  const home = item('', t('nav.home'), <Home {...icon} />);
  const library = item('/library', t('nav.library'), <BookOpen {...icon} />);
  const quran = item('/quran', t('nav.quran'), <BookText {...icon} />);
  const search = item('/search', t('nav.search'), <Search {...icon} />);
  const ask = item('/ask', t('nav.ask'), <MessageCircleQuestion {...icon} />);
  const explore = item('/explore', t('nav.explore'), <Compass {...icon} />);
  const saved = item('/me/bookmarks', t('nav.saved'), <Bookmark {...icon} />);
  const profile = item('/me', t('nav.profile'), <User {...icon} />);
  if (saved.current) profile.current = false;
  const settingsHref = `${base}/settings`;
  const settingsCurrent = path.startsWith(settingsHref) || path.startsWith(`${base}/me/settings`);
  if (settingsCurrent) profile.current = false;
  const adminHref = `${base}/admin`;

  return (
    <>
      <header className="app-topbar">
        <Link href={base} className="app-topbar__brand" aria-label={t('nav.home')}>
          <Rosette width={28} height={28} style={{ opacity: 1 }} />
        </Link>
        <LanguageSwitcher locale={locale} label={t('nav.language')} compact />
        <Link
          href={explore.href}
          className="app-topbar__btn"
          aria-label={t('nav.explore')}
          aria-current={explore.current ? 'page' : undefined}
        >
          <Compass size={20} strokeWidth={1.5} aria-hidden />
        </Link>
        <Link
          href={settingsHref}
          className="app-topbar__btn"
          aria-label={t('nav.settings')}
          aria-current={settingsCurrent ? 'page' : undefined}
        >
          <Settings size={20} strokeWidth={1.5} aria-hidden />
        </Link>
      </header>
      <Sidebar
        label={t('nav.main')}
        brandHref={base}
        items={[home, library, quran, search, ask, explore, saved, profile]}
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
            <LanguageSwitcher locale={locale} label={t('nav.language')} />
          </>
        }
      />
      <BottomNav label={t('nav.main')} items={[home, library, search, ask, profile]} />
    </>
  );
}
