const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const nodeExternals = require('webpack-node-externals');
const { join } = require('path');

module.exports = {
  output: {
    path: join(__dirname, 'dist'),
    clean: true,
    ...(process.env.NODE_ENV !== 'production' && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  // Externalize all node_modules so Node's native CJS handling resolves them at
  // runtime (webpack's ESM interop breaks pg's `class extends Pool`), but bundle
  // @fit/* workspace packages (TS source, resolved via tsconfig paths) — the
  // Dockerfile runtime copies only dist/apps/worker + the generated prisma client.
  externals: [
    nodeExternals({
      modulesDir: join(__dirname, '../../node_modules'),
      allowlist: [/^@fit\//],
    }),
  ],
  resolve: {
    conditionNames: ['@fit/source', 'node', 'require', 'import'],
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      // No static assets: this is a Node backend service. Must stay [] —
      // NxAppWebpackPlugin eagerly fs.statSync()s each entry at config load,
      // so a dangling path here breaks `webpack-cli build` before compilation.
      assets: [],
      optimization: false,
      outputHashing: 'none',
      generatePackageJson: false,
      sourceMap: process.env.NODE_ENV !== 'production',
      externalDependencies: 'none',
      mergeExternals: true,
    })
  ],
};
