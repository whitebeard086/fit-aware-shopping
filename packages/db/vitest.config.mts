import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const dbDir = import.meta.dirname;

export default defineConfig(() => ({
  root: dbDir,
  cacheDir: '../../node_modules/.vite/packages/db',
  resolve: {
    alias: {
      '@fit/types': resolve(dbDir, '../types/src/index.ts'),
    },
  },
  test: {
    name: 'db',
    watch: false,
    globals: true,
    environment: 'node',
    passWithNoTests: true,
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
