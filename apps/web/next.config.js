const path = require('node:path');

/** Include the exact reviewed migration set in all governed route bundles. */
module.exports = {
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  outputFileTracingIncludes: {
    '/*': ['../../supabase/migrations/**/*.sql'],
  },
  experimental: { externalDir: true },
};
