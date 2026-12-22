'use client';

import { usePathname } from 'next/navigation';
import {
  BookA,
  BookOpen,
  Bookmark,
  Home,
  MessageCircleQuestion,
  Search,
  User,
  BookText,
} from 'lucide-react';
import { BottomNav, Sidebar, type NavItem } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';

const icon = { size: 22, strokeWidth: 1.5, 'aria-hidden': true } as const;

/** Sidebar on desktop, five-item bottom bar on mobile. */
export function Nav({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const path = usePathname() ?? '';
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
  const dictionary = item('/dictionary', t('nav.dictionary'), <BookA {...icon} />);
  const ask = item('/ask', t('nav.ask'), <MessageCircleQuestion {...icon} />);
  const saved = item('/me/bookmarks', t('nav.saved'), <Bookmark {...icon} />);
  const profile = item('/me', t('nav.profile'), <User {...icon} />);
  if (saved.current) profile.current = false;
  return (
    <>
      <Sidebar
        label={t('nav.main')}
        brandHref={base}
        items={[home, library, quran, search, dictionary, ask, saved, profile]}
      />
      <BottomNav label={t('nav.main')} items={[home, library, search, ask, profile]} />
    </>
  );
}
