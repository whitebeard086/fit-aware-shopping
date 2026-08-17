import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Check My Fit',
    description: 'Browser extension for clothing fit evaluation — extract size charts and get personalized size recommendations.',
    permissions: ['sidePanel', 'storage', 'activeTab'],
  },
  webExt: {
    disabled: true,
  },
});
