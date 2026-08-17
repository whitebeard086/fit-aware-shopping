import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const apiClientDir = import.meta.dirname;

export default defineConfig(() => ({
  root: apiClientDir,
  cacheDir: '../../node_modules/.vite/packages/api-client',
  resolve: {
    alias: {
      '@fit/types': resolve(apiClientDir, '../types/src/index.ts'),
      '@fit/measurements': resolve(apiClientDir, '../measurements/src/index.ts'),
    },
  },
  test: {
    name: 'api-client',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec,e2e-spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
