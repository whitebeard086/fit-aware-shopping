import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const extensionDir = import.meta.dirname;

export default defineConfig(() => ({
  root: extensionDir,
  cacheDir: '../../node_modules/.vite/apps/extension',
  resolve: {
    alias: {
      '@fit/types': resolve(extensionDir, '../../packages/types/src/index.ts'),
      '@fit/measurements': resolve(extensionDir, '../../packages/measurements/src/index.ts'),
      '@fit/api-client': resolve(extensionDir, '../../packages/api-client/src/index.ts'),
      '@fit/extraction': resolve(extensionDir, '../../packages/extraction/src/index.ts'),
    },
  },
  test: {
    name: 'extension',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{entrypoints,lib,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
