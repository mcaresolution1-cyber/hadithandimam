'use client';

/**
 * Installing the web app to the home screen or desktop. Chrome, Edge and Samsung Internet fire
 * `beforeinstallprompt` once per page load; it is kept here so any button can use it later.
 * Safari (iPhone, iPad, Mac) has no such event: those readers get short instructions instead.
 */
export interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export function subscribeInstall(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
export const installEvent = () => deferred;
export const wasInstalled = () => installed;

/** Running as the installed app (from the home screen or desktop icon). */
export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

export type InstallPlatform = 'ios-safari' | 'ios-other' | 'android' | 'mac-safari' | 'desktop';
export function installPlatform(
  ua = navigator.userAgent,
  touch = navigator.maxTouchPoints,
): InstallPlatform {
  // iPadOS reports itself as a Mac; touch points give it away.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) ? 'ios-other' : 'ios-safari';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua))
    return 'mac-safari';
  return 'desktop';
}

/** Shows the browser's install dialog. True when the reader accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  await e.prompt();
  const { outcome } = await e.userChoice;
  deferred = null; // the event can be used once
  emit();
  return outcome === 'accepted';
}
