import type { ReactNode } from 'react';
import { Rosette } from '../ornaments.js';

export interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  current?: boolean;
}

function Item({ item }: { item: NavItem }) {
  return (
    <a className="hl-navitem" href={item.href} aria-current={item.current ? 'page' : undefined}>
      {item.icon}
      <span>{item.label}</span>
    </a>
  );
}

/** Desktop: slim sidebar. Hidden below 900px. */
export function Sidebar({
  items,
  label,
  brandHref,
}: {
  items: NavItem[];
  label: string;
  brandHref: string;
}) {
  return (
    <nav className="hl-sidebar" aria-label={label}>
      <a href={brandHref} className="hl-sidebar__brand" aria-label={label}>
        <Rosette width={36} height={36} style={{ opacity: 1 }} />
      </a>
      {items.map((i) => (
        <Item key={i.href} item={i} />
      ))}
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
