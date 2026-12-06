/** @type {import('next').NextConfig} */
const path = require('node:path');
const nextConfig = {
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  experimental: {
    externalDir: true,
    outputFileTracingRoot: __dirname,
    outputFileTracingIncludes: {
      '/*': [path.posix.join('../../', 'supabase', 'migrations', '**', '*.sql')],
    },
  },
};

module.exports = nextConfig;
