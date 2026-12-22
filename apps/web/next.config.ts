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

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@hl/shared', '@hl/ui', '@hl/api-client'],
  poweredByHeader: false,
  // Lint runs in CI via the root ESLint config.
  eslint: { ignoreDuringBuilds: true },
  // The browser talks to the API through /api on the web origin, so the session cookie is
  // first-party and no CORS preflight is needed. Server components call API_URL directly.
  async rewrites() {
    const api = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
    return [{ source: '/api/v1/:path*', destination: `${api}/v1/:path*` }];
  },
  // Workspace packages use ESM-style `./x.js` imports for `./x.ts(x)` sources.
  webpack(config) {
    config.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'] };
    return config;
  },
};

export default withSerwist(nextConfig);
