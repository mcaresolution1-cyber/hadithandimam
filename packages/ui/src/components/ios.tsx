'use client';

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { BottomSheet } from './interactive.js';

export interface PickerOption {
  value: string;
  label: ReactNode;
  /** Plain text for search and the button, when `label` is not a string. */
  text?: string;
  /** Second line in the list, e.g. a country or an author. */
  detail?: ReactNode;
  lang?: string;
  disabled?: boolean;
}

const textOf = (o: PickerOption) =>
  o.text ?? (typeof o.label === 'string' ? o.label : String(o.value));

/**
 * The app's only drop-down: a rounded pill showing the current choice that opens a bottom sheet
 * with a check-marked list (searchable when long). Works inside forms like a <select>: with a
 * `name` it submits through a hidden input, so server forms need no JavaScript changes.
 */
export function Picker({
  options,
  value: controlled,
  defaultValue,
  onChange,
  label,
  name,
  id,
  placeholder,
  required,
  searchable,
  searchLabel = 'Search',
  className,
  submitOnChange,
  disabled,
}: {
  options: PickerOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Sheet title and the button's accessible name. */
  label: string;
  name?: string;
  id?: string;
  placeholder?: string;
  required?: boolean;
  /** Shows a search field; on by default for more than 12 options. */
  searchable?: boolean;
  searchLabel?: string;
  className?: string;
  /** Submit the surrounding form as soon as a choice is made (filters). */
  submitOnChange?: boolean;
  disabled?: boolean;
}) {
  const [own, setOwn] = useState(defaultValue ?? '');
  const value = controlled ?? own;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const hidden = useRef<HTMLInputElement>(null);
  const listId = useId();
  const current = options.find((o) => o.value === value);
  const withSearch = searchable ?? options.length > 12;
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? options.filter((o) => textOf(o).toLowerCase().includes(needle)) : options;
  }, [options, q]);

  const choose = (v: string) => {
    if (controlled === undefined) setOwn(v);
    onChange?.(v);
    setOpen(false);
    setQ('');
    if (submitOnChange)
      // Let the hidden input take the new value before the form reads it.
      setTimeout(() => hidden.current?.form?.requestSubmit(), 0);
  };

  return (
    <>
      <button
        type="button"
        id={id}
        className={['hl-picker', className].filter(Boolean).join(' ')}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        aria-label={`${label}: ${current ? textOf(current) : (placeholder ?? '')}`}
        onClick={() => setOpen(true)}
      >
        <span className="hl-picker__value" lang={current?.lang}>
          {current ? current.label : (placeholder ?? label)}
        </span>
        <svg className="hl-picker__chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </button>
      {name ? (
        <input
          ref={hidden}
          type="text"
          tabIndex={-1}
          aria-hidden
          className="hl-picker__native"
          name={name}
          value={value}
          required={required}
          onChange={() => {}}
          // A required, empty picker: open it instead of the browser's bubble on a hidden field.
          onInvalid={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
        />
      ) : null}
      <BottomSheet open={open} onClose={() => setOpen(false)} title={label}>
        <h2 className="hl-sheet__title">{label}</h2>
        {withSearch ? (
          <input
            className="hl-input hl-picker__search"
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            aria-controls={listId}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        ) : null}
        <ul className="hl-grouped hl-picker__list" id={listId} role="listbox" aria-label={label}>
          {shown.map((o) => {
            const on = o.value === value;
            return (
              <li key={o.value} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  disabled={o.disabled}
                  className="hl-grouped__row"
                  onClick={() => choose(o.value)}
                >
                  <span className="hl-grouped__main">
                    <span lang={o.lang}>{o.label}</span>
                    {o.detail ? <small>{o.detail}</small> : null}
                  </span>
                  {on ? (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 18 18"
                      aria-hidden
                      className="hl-check"
                    >
                      <path
                        d="M3.5 9.5 7.5 13 14.5 5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </>
  );
}

/**
 * Slider with a filled track and a round thumb. Drag, tap the track, or use the arrow keys,
 * Home/End and Page Up/Down. Mirrored in right-to-left pages.
 */
export function Slider({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  valueText,
  id,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  /** Spoken value, e.g. "1.25 times" or "2:31 of 5:00". */
  valueText?: string;
  id?: string;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const span = max - min || 1;
  const pct = Math.min(100, Math.max(0, ((value - min) / span) * 100));
  const snap = (v: number) => {
    const n = Math.round((v - min) / step) * step + min;
    return Math.min(max, Math.max(min, Number(n.toFixed(6))));
  };
  const fromPointer = (clientX: number) => {
    const el = track.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const rtl = getComputedStyle(el).direction === 'rtl';
    let f = (clientX - r.left) / (r.width || 1);
    if (rtl) f = 1 - f;
    onChange(snap(min + Math.min(1, Math.max(0, f)) * span));
  };
  return (
    <div
      ref={track}
      id={id}
      className={['hl-slider', drag ? 'is-drag' : '', className].filter(Boolean).join(' ')}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      style={{ ['--pct' as string]: `${pct}%` }}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDrag(true);
        fromPointer(e.clientX);
      }}
      onPointerMove={(e) => drag && fromPointer(e.clientX)}
      onPointerUp={() => setDrag(false)}
      onPointerCancel={() => setDrag(false)}
      onKeyDown={(e) => {
        const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
        const big = Math.max(step, span / 10);
        const k = e.key;
        let next: number | null = null;
        if (k === 'ArrowUp' || k === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = value + step;
        else if (k === 'ArrowDown' || k === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = value - step;
        else if (k === 'PageUp') next = value + big;
        else if (k === 'PageDown') next = value - big;
        else if (k === 'Home') next = min;
        else if (k === 'End') next = max;
        if (next === null) return;
        e.preventDefault();
        onChange(snap(next));
      }}
    >
      <span className="hl-slider__track">
        <span className="hl-slider__fill" />
      </span>
      <span className="hl-slider__thumb" />
    </div>
  );
}

/** On/off switch (a real switch role, so screen readers say "on" or "off"). */
export function Toggle({
  checked,
  onChange,
  label,
  id,
  disabled,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="hl-toggle"
      onClick={() => onChange(!checked)}
    >
      <span className="hl-toggle__knob" />
    </button>
  );
}

/** Collapses a large title into the compact top bar once it scrolls out of view. */
export function useScrolledPast(px = 48) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const on = () => setPast(window.scrollY > px);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [px]);
  return past;
}
