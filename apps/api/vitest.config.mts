import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/apps/api',
  resolve: {
    alias: {
      '@fit/types': resolve(__dirname, '../types/src/index.ts'),
      '@fit/measurements': resolve(__dirname, '../measurements/src/index.ts'),
      '@fit/fit-engine': resolve(__dirname, '../fit-engine/src/index.ts'),
      '@fit/db': resolve(__dirname, '../db/src/index.ts'),
    },
  },
  test: {
    name: 'api',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
