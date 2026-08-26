import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Pin the dev server away from WXT's default (3000) — that port belongs to the
  // NestJS API (`PORT=3000`). Without this, WXT's port check binds [::1]:3000,
  // which Windows allows alongside the API's wildcard listeners; the dev server
  // then hijacks all localhost:3000 requests (::1 resolves first on Windows),
  // making every API endpoint return 404 while `nx serve extension` runs.
  // NOTE: the config path is dev.server.port (verified against wxt 0.20.27
  // resolve-config.mjs) — NOT devServer.port, which is silently ignored.
  dev: {
    server: {
      port: 3100,
    },
  },
  manifest: {
    name: 'Check My Fit',
    description: 'Browser extension for clothing fit evaluation — extract size charts and get personalized size recommendations.',
    permissions: ['sidePanel', 'storage', 'activeTab'],
  },
  webExt: {
    disabled: true,
  },
});
