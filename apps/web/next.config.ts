import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  eslint: {
    // ESLint runs as a separate Nx target (nx lint web), not during build.
    ignoreDuringBuilds: true,
  },
  transpilePackages: [
    '@fit/api-client',
    '@fit/types',
    '@fit/measurements',
  ],
  webpack: (config) => {
    // Workspace packages use .js extensions (NodeNext convention) but resolve
    // to .ts source files via the @fit/source condition. Tell webpack to try
    // .ts extensions when a .js import can't be resolved.
    const existingAlias = config.resolve?.alias ?? {};
    config.resolve = {
      ...config.resolve,
      alias: existingAlias,
      extensionAlias: {
        '.js': ['.ts', '.tsx', '.js'],
        '.jsx': ['.tsx', '.jsx'],
      },
    };
    return config;
  },
};

export default nextConfig;
