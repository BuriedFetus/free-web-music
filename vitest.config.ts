import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['packages/*/test/**/*.test.{ts,tsx}', 'apps/*/test/**/*.test.ts'],
    css: false,
    // its saved copies keep an old file list: scene.test.ts (contract N10) did not see a new instrument's files
    fsModuleCache: false,
  },
});
