const path = require('node:path');

/** Include the exact governed migration files in serverless route bundles.
 * The runtime verifies checksums at start; it never applies DDL on request.
 */
module.exports = {
  reactStrictMode: true,
  experimental: {
    externalDir: true,
    outputFileTracingRoot: path.resolve(__dirname, '../..'),
    outputFileTracingIncludes: {
      '/api/**/*': ['../../supabase/migrations/**/*.sql'],
    },
  },
};
