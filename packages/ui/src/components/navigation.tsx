import type { ReactNode } from 'react';
import { UiLink } from './link.js';
import { Rosette } from '../ornaments.js';

export interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  current?: boolean;
}

function Item({ item }: { item: NavItem }) {
  return (
    <UiLink
      className="hl-navitem"
      href={item.href}
      // The tabs are prefetched in full (not only their loading state) as soon as the bar is
      // shown, so a tap opens the page from memory instead of waiting for the server.
      prefetch
      aria-current={item.current ? 'page' : undefined}
    >
      {item.icon}
      <span>{item.label}</span>
    </UiLink>
  );
}

/** Desktop: slim sidebar. Hidden below 900px. */
export function Sidebar({
  items,
  label,
  brandHref,
  footer,
}: {
  items: NavItem[];
  label: string;
  brandHref: string;
  /** Pinned to the bottom: language switcher, settings, admin. */
  footer?: ReactNode;
}) {
  return (
    <nav className="hl-sidebar" aria-label={label}>
      <UiLink href={brandHref} className="hl-sidebar__brand" aria-label={label}>
        <Rosette width={36} height={36} style={{ opacity: 1 }} />
      </UiLink>
      {items.map((i) => (
        <Item key={i.href} item={i} />
      ))}
      {footer ? <div className="hl-sidebar__foot">{footer}</div> : null}
    </nav>
  );
}

/** Mobile: five-item bottom nav. Hidden from 900px. */
export function BottomNav({ items, label }: { items: NavItem[]; label: string }) {
  return (
    <nav className="hl-bottomnav" aria-label={label}>
      {items.slice(0, 5).map((i) => (
        <Item key={i.href} item={i} />
      ))}
    </nav>
  );
}

export function TopBar({
  title,
  start,
  end,
}: {
  title?: ReactNode;
  start?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <header className="hl-topbar">
      {start}
      <div className="hl-topbar__title">{title}</div>
      {end}
    </header>
  );
}
