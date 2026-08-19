import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const extractionDir = import.meta.dirname;

export default defineConfig(() => ({
  root: extractionDir,
  cacheDir: '../../node_modules/.vite/packages/extraction',
  resolve: {
    alias: {
      '@fit/types': resolve(extractionDir, '../types/src/index.ts'),
      '@fit/measurements': resolve(extractionDir, '../measurements/src/index.ts'),
    },
  },
  test: {
    name: 'extraction',
    watch: false,
    globals: true,
    environment: 'jsdom',
    // Fixture host URL + runScripts: 'outside-only' (never 'dangerously') so
    // no page JS ever executes in fixture replay (T-04-01 mitigation).
    environmentOptions: {
      jsdom: {
        url: 'http://localhost:8080/product/shirt-1.html',
        runScripts: 'outside-only',
      },
    },
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));