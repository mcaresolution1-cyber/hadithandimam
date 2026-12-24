import type { NextConfig } from 'next';
import withSerwistInit from '@serwist/next';

// A revision for the precached offline pages: changes with every build.
const revision = process.env.GIT_SHA ?? String(Date.now());
const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  // The worker is only built for production; `next dev` runs without it.
  disable: process.env.NODE_ENV !== 'production',
  register: false,
  // Never reload the page when the connection returns: it would lose the reader's place or an
  // unsaved note. The app shows a "back online" notice and syncs instead.
  reloadOnOnline: false,
  additionalPrecacheEntries: ['en', 'ur', 'ar'].map((l) => ({ url: `/${l}/offline`, revision })),
});

/*
 * Security headers for every page. Everything the app loads is same-origin (fonts are
 * self-hosted, the API is proxied under /api), so the policy names no other host. Next's inline
 * bootstrap scripts need 'unsafe-inline' for script-src unless every page is rendered per request
 * with a nonce, which would end static caching; object-src, base-uri, form-action and
 * frame-ancestors are locked down instead. Quran recitations stream straight from the free
 * EveryAyah and Islamic Network CDNs (media only). See docs/deployment.md.
 */
const QARI_HOSTS = 'https://everyayah.com https://cdn.islamic.network';
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `media-src 'self' blob: ${QARI_HOSTS}`,
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    // Geolocation for this site only (prayer times and Qibla ask before using it).
    value: 'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()',
  },
];
/*
 * HSTS and COOP mean nothing over plain HTTP (browsers ignore them and log a warning), so they
 * are sent only when the request reached the proxy over HTTPS. Caddy and Cloudflare set
 * X-Forwarded-Proto.
 */
const secureOnlyHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@hl/shared', '@hl/ui', '@hl/api-client'],
  poweredByHeader: false,
  experimental: {
    // Keep visited and prefetched pages in the browser's router cache, so moving between the
    // five tabs (and back to a chapter) shows the page at once instead of waiting for the server.
    // The page refreshes in the background when the cached copy is older than this.
    staleTimes: { dynamic: 180, static: 600 },
  },
  // Lint runs in CI via the root ESLint config.
  eslint: { ignoreDuringBuilds: true },
  // The browser reaches the API through /api/v1 on the web origin: app/api/v1/[...path]/route.ts
  // proxies it at request time, so API_URL is read at runtime (a rewrite fixes it at build).
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        source: '/:path*',
        has: [{ type: 'header', key: 'x-forwarded-proto', value: 'https' }],
        headers: secureOnlyHeaders,
      },
    ];
  },
  // Workspace packages use ESM-style `./x.js` imports for `./x.ts(x)` sources.
  webpack(config) {
    config.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'] };
    return config;
  },
};

export default withSerwist(nextConfig);
