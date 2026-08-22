import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const workerDir = import.meta.dirname;

export default defineConfig(() => ({
  root: workerDir,
  cacheDir: '../../node_modules/.vite/apps/worker',
  resolve: {
    alias: {
      '@fit/types': resolve(workerDir, '../../packages/types/src/index.ts'),
      '@fit/measurements': resolve(workerDir, '../../packages/measurements/src/index.ts'),
      '@fit/fit-engine': resolve(workerDir, '../../packages/fit-engine/src/index.ts'),
      '@fit/db': resolve(workerDir, '../../packages/db/src/index.ts'),
      '@fit/ai-extraction': resolve(workerDir, '../../packages/ai-extraction/src/index.ts'),
      '@fit/extraction': resolve(workerDir, '../../packages/extraction/src/index.ts'),
      '@fit/extraction-core': resolve(workerDir, '../../packages/extraction-core/src/index.ts'),
    },
  },
  test: {
    name: 'worker',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec,e2e-spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    // Hermetic test secrets (mirrors apps/api).
    env: {
      JWT_SECRET: 'test-jwt-secret-0123456789abcdef',
      REFRESH_TOKEN_SECRET: 'test-refresh-secret-0123456789abcdef',
    },
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
