import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@hl/shared'],
  poweredByHeader: false,
  // Lint runs in CI via the root ESLint config.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
