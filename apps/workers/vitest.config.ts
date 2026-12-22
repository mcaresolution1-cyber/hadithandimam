import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Content tests load the importers' offline fixtures (real excerpts) into a test database.
    env: { RAW_DIR: fileURLToPath(new URL('../../data/importers/__fixtures__', import.meta.url)) },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
