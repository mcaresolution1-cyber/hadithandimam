import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';
import { UiLink } from './link.js';
import { Divider, Rosette } from '../ornaments.js';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
interface BtnBase {
  variant?: Variant;
  size?: 'md' | 'sm';
  icon?: boolean;
  block?: boolean;
  loading?: boolean;
}

function btnClass({ variant = 'secondary', size = 'md', icon, block }: BtnBase, extra?: string) {
  return cx(
    'hl-btn',
    `hl-btn--${variant}`,
    size === 'sm' && 'hl-btn--sm',
    icon && 'hl-btn--icon',
    block && 'hl-btn--block',
    extra,
  );
}

/** Button with primary, secondary, ghost and icon styles. `loading` keeps its width and shows a spinner. */
export function Button({
  variant,
  size,
  icon,
  block,
  loading,
  className,
  disabled,
  children,
  ...rest
}: BtnBase & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={btnClass({ variant, size, icon, block }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}

/** A link styled as a button. */
export function ButtonLink({
  variant,
  size,
  icon,
  block,
  className,
  children,
  ...rest
}: BtnBase & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <UiLink
      className={btnClass({ variant, size, icon, block }, className)}
      {...rest}
      href={rest.href ?? '#'}
    >
      {children}
    </UiLink>
  );
}

export function Field({
  label,
  error,
  children,
  htmlFor,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="hl-field">
      <label className="hl-field__label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <span className="hl-field__error" id={`${htmlFor}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function Input({
  className,
  invalid,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input className={cx('hl-input', className)} aria-invalid={invalid || undefined} {...rest} />
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx('hl-input', className)} {...rest} />;
}

const SearchIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

/** Search field; submit by Enter inside a form. */
export function SearchBar({
  label,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <div className="hl-search" role="search">
      <span className="hl-search__icon">
        <SearchIcon />
      </span>
      <Input type="search" aria-label={label} enterKeyHint="search" autoComplete="off" {...rest} />
    </div>
  );
}

export function Chip({
  pressed,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { pressed?: boolean }) {
  return (
    <button type="button" className={cx('hl-chip', className)} aria-pressed={pressed} {...rest} />
  );
}

export function ChipLink({
  pressed,
  className,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { pressed?: boolean }) {
  // Links cannot be "pressed"; the selected filter is the current one (WCAG 4.1.2).
  return (
    <UiLink
      className={cx('hl-chip', className)}
      aria-current={pressed ? 'true' : undefined}
      data-selected={pressed ? '' : undefined}
      {...rest}
      href={rest.href ?? '#'}
    />
  );
}

export function Card({
  className,
  children,
  as = 'div',
  href,
}: {
  className?: string;
  children: ReactNode;
  as?: 'div' | 'article' | 'section';
  href?: string;
}) {
  if (href)
    return (
      <UiLink href={href} className={cx('hl-card', className)}>
        {children}
      </UiLink>
    );
  const Tag = as;
  return <Tag className={cx('hl-card', className)}>{children}</Tag>;
}

export function ListRow({
  href,
  title,
  subtitle,
  meta,
  leading,
  lang,
  dir,
}: {
  href?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  leading?: ReactNode;
  lang?: string;
  dir?: 'rtl' | 'ltr';
}) {
  const body = (
    <>
      {leading}
      <span className="hl-row__main">
        <span className="hl-row__title" lang={lang} dir={dir}>
          {title}
        </span>
        {subtitle ? <span className="hl-row__sub">{subtitle}</span> : null}
      </span>
      {meta ? <span className="hl-row__meta">{meta}</span> : null}
    </>
  );
  return (
    <li>
      {href ? (
        <UiLink className="hl-row" href={href}>
          {body}
        </UiLink>
      ) : (
        <div className="hl-row">{body}</div>
      )}
    </li>
  );
}

/** Loading placeholder shaped like lines of text. */
export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number; label?: string }) {
  return (
    <div className="hl-skeleton" role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, i) => (
        <span
          key={i}
          className="hl-skeleton__line"
          style={{ width: i === lines - 1 ? '60%' : `${92 - (i % 3) * 6}%` }}
        />
      ))}
    </div>
  );
}

/** Empty, offline and error states with the faint rosette. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="hl-empty">
      <Rosette />
      <p className="hl-empty__title">{title}</p>
      {children ? <div>{children}</div> : null}
      {action}
    </div>
  );
}

export { Divider };
