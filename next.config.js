/** @type {import('next').NextConfig} */
const path = require('node:path');
const nextConfig = {
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  outputFileTracingRoot: __dirname,
  outputFileTracingIncludes: {
    '/*': [path.posix.join('../../', 'supabase', 'migrations', '**', '*.sql')],
  },
  experimental: {
    externalDir: true,
  },
};

module.exports = nextConfig;
