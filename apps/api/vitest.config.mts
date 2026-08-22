import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const apiDir = import.meta.dirname;

export default defineConfig(() => ({
  root: apiDir,
  cacheDir: '../../node_modules/.vite/apps/api',
  resolve: {
    alias: {
      '@fit/types': resolve(apiDir, '../../packages/types/src/index.ts'),
      '@fit/measurements': resolve(apiDir, '../../packages/measurements/src/index.ts'),
      '@fit/fit-engine': resolve(apiDir, '../../packages/fit-engine/src/index.ts'),
      '@fit/db': resolve(apiDir, '../../packages/db/src/index.ts'),
      '@fit/ai-extraction': resolve(apiDir, '../../packages/ai-extraction/src/index.ts'),
      '@fit/extraction': resolve(apiDir, '../../packages/extraction/src/index.ts'),
      '@fit/extraction-core': resolve(apiDir, '../../packages/extraction-core/src/index.ts'),
    },
  },
  test: {
    name: 'api',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec,e2e-spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    // Hermetic test secrets: JwtModule.register reads process.env at module-import
    // time, before any spec code runs; the repo-root .env is not loaded when the
    // test cwd is apps/api. Test-only values (>=32 bytes for HS256).
    // REDIS_URL/DATABASE_URL fall back to local defaults so the app bootstraps in
    // direct runs; CI supplies the real values via the runner env (compose).
    env: {
      JWT_SECRET: 'test-jwt-secret-0123456789abcdef',
      REFRESH_TOKEN_SECRET: 'test-refresh-secret-0123456789abcdef',
      REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
      DATABASE_URL:
        process.env.DATABASE_URL ?? 'postgresql://fit:fit@localhost:5432/fit',
    },
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
