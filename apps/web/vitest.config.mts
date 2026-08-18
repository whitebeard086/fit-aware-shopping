import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const webDir = import.meta.dirname;

export default defineConfig(() => ({
  root: webDir,
  cacheDir: '../../node_modules/.vite/apps/web',
  resolve: {
    alias: {
      '@fit/types': resolve(webDir, '../../packages/types/src/index.ts'),
      '@fit/api-client': resolve(webDir, '../../packages/api-client/src/index.ts'),
      '@': resolve(webDir, '.'),
    },
  },
  test: {
    name: 'web',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{app,components,lib,tests}/**/*.{test,spec}.{ts,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
