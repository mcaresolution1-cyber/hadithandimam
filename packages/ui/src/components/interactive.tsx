'use client';

import type React from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

/** Segmented control (e.g. the Arabic/Urdu/English toggle). Multi-select when `multiple`. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  multiple = false,
}: {
  options: { value: T; label: ReactNode; lang?: string }[];
  value: T[];
  onChange: (next: T[]) => void;
  label: string;
  multiple?: boolean;
}) {
  const index = multiple ? -1 : options.findIndex((o) => value.includes(o.value));
  return (
    <div
      className={multiple ? 'hl-segmented' : 'hl-segmented hl-segmented--slide'}
      role="group"
      aria-label={label}
      style={
        multiple ? undefined : ({ '--n': options.length, '--i': index } as React.CSSProperties)
      }
    >
      {index >= 0 ? <span className="hl-segmented__thumb" aria-hidden /> : null}
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            lang={o.lang}
            aria-pressed={on}
            onClick={() => {
              if (!multiple) return onChange([o.value]);
              const next = on ? value.filter((v) => v !== o.value) : [...value, o.value];
              if (next.length) onChange(next); // keep at least one selected
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Accessible tabs with arrow-key navigation (mirrored in RTL). */
export function Tabs({
  tabs,
  initial = 0,
  label,
}: {
  tabs: { id: string; label: ReactNode; panel: ReactNode }[];
  initial?: number;
  label: string;
}) {
  const [active, setActive] = useState(initial);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const step =
      e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
    if (!step) return;
    const next = (active + step + tabs.length) % tabs.length;
    setActive(next);
    refs.current[next]?.focus();
  };
  return (
    <div>
      <div className="hl-tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            className="hl-tab"
            id={`${base}-tab-${t.id}`}
            aria-selected={i === active}
            aria-controls={`${base}-panel-${t.id}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${base}-panel-${t.id}`}
          aria-labelledby={`${base}-tab-${t.id}`}
          hidden={i !== active}
          style={{ paddingTop: 16 }}
        >
          {t.panel}
        </div>
      ))}
    </div>
  );
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
}

function useFocusTrap(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !ref.current) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => [
      ...el.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])',
      ),
    ];
    (focusables()[0] ?? el).focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f[f.length - 1]!.focus();
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault();
        f[0]!.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [open]);
  return ref;
}

/** Bottom sheet on mobile, floating panel on desktop. Drag the handle down to close. */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  useEscape(open, onClose);
  const ref = useFocusTrap(open);
  const start = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <>
      <div className="hl-scrim hl-scrim--sheet" onClick={onClose} />
      <div
        ref={ref}
        className="hl-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
      >
        <div
          className="hl-sheet__handle"
          onPointerDown={(e) => {
            start.current = e.clientY;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) =>
            start.current !== null && setDrag(Math.max(0, e.clientY - start.current))
          }
          onPointerUp={() => {
            if (drag > 80) onClose();
            start.current = null;
            setDrag(0);
          }}
        />
        {children}
      </div>
    </>,
    document.body,
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  useEscape(open, onClose);
  const ref = useFocusTrap(open);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <>
      <div className="hl-scrim" onClick={onClose} />
      <div className="hl-modal" onClick={onClose}>
        <div
          ref={ref}
          className="hl-modal__box"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        >
          <h2>{title}</h2>
          {children}
        </div>
      </div>
    </>,
    document.body,
  );
}

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

/** Short, polite status messages (copied, saved, offline...). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; message: string }[]>([]);
  const show = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-2), { id, message }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 3000);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="hl-toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="hl-toast">
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
