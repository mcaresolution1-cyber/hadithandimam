import type { NextConfig } from 'next';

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

export default nextConfig;
