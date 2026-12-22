import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@hl/shared', '@hl/ui', '@hl/api-client'],
  poweredByHeader: false,
  // Lint runs in CI via the root ESLint config.
  eslint: { ignoreDuringBuilds: true },
  // Workspace packages use ESM-style `./x.js` imports for `./x.ts(x)` sources.
  webpack(config) {
    config.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'] };
    return config;
  },
};

export default nextConfig;
