import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // Importers read their "downloads" from small real excerpts, so tests never hit the network.
    env: { RAW_DIR: fileURLToPath(new URL('./importers/__fixtures__', import.meta.url)) },
  },
});
