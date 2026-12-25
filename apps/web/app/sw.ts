/// <reference lib="webworker" />
import { defaultCache } from '@serwist/next/worker';
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  RangeRequestsPlugin,
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

const LOCALES = ['en', 'ur', 'ar'];
const localeOf = (url: URL) =>
  LOCALES.find((l) => url.pathname === `/${l}` || url.pathname.startsWith(`/${l}/`)) ?? 'en';

/**
 * Qari recitations stream straight from their CDNs, untouched by this worker. They come back
 * opaque (no CORS mode on <audio>), and the default rule for .mp3 would cache them and answer
 * Range requests from that copy, which fails for opaque responses. Registered before Serwist's
 * own listener and stopping it, so the browser fetches these natively (its HTTP cache keeps them).
 */
const QARI_HOSTS = new Set(['everyayah.com', 'cdn.islamic.network']);
self.addEventListener('fetch', (event) => {
  if (QARI_HOSTS.has(new URL(event.request.url).hostname)) event.stopImmediatePropagation();
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Personal data, sign-in and book packs never go into the HTTP cache: personal data lives in
    // IndexedDB (synced), packs are stored there by the download button.
    {
      matcher: ({ url, sameOrigin }) =>
        sameOrigin && /^\/api\/v1\/(me|auth|offline)(\/|$)/.test(url.pathname),
      handler: new NetworkOnly(),
    },
    // Audio: tracks saved for offline listening live in their own cache (the player's "Save"
    // button); everything else streams. Range requests are answered from the saved copy, so
    // seeking works offline too.
    {
      matcher: ({ url, sameOrigin }) =>
        sameOrigin && /^\/api\/v1\/audio\/tracks\/\d+\/file$/.test(url.pathname),
      handler: new CacheFirst({
        cacheName: 'hl-audio-v1',
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new RangeRequestsPlugin(),
          // Only what the reader saved is kept; nothing is added on its own.
          { cacheWillUpdate: async () => null },
        ],
      }),
    },
    // Pages: network first, so content stays fresh; the last copy of each page read is kept for
    // offline use. Downloaded books render from IndexedDB through the offline fallback.
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        request.mode === 'navigate' &&
        !/\/(signin|register|forgot|reset|verify)(\/|$)/.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'pages',
        networkTimeoutSeconds: 4,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 30 * 24 * 3600 }),
        ],
      }),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: LOCALES.map((l) => ({
      url: `/${l}/offline`,
      matcher: ({ request }: { request: Request }) =>
        request.destination === 'document' && localeOf(new URL(request.url)) === l,
    })),
  },
});

// The page asks the waiting worker to take over when the reader chooses "Reload".
self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

// Web push: the API sends { title, body, url }.
self.addEventListener('push', (event) => {
  let data: { title?: string; body?: string; url?: string; tag?: string } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'Library', {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag,
      data: { url: data.url ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(
    (event.notification.data as { url?: string })?.url ?? '/',
    self.location.origin,
  );
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = all.find((c) => new URL(c.url).pathname === target.pathname);
      if (open) return open.focus();
      return self.clients.openWindow(target.href);
    })(),
  );
});

serwist.addEventListeners();
