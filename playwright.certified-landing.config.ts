import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: [
    'browser-certified-staging-landing.spec.ts',
    'browser-reference-landing-interactions.spec.ts',
  ],
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    baseURL: 'http://127.0.0.1:3027',
    browserName: 'chromium',
    launchOptions: {
      executablePath: process.env.ASSURAPAY_QA_CHROMIUM || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node_modules/.bin/next dev apps/web --hostname 127.0.0.1 --port 3027',
    url: 'http://127.0.0.1:3027/',
    timeout: 180000,
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'development',
      ASSURAPAY_DEPLOYMENT: 'development',
      ASSURAPAY_PERSISTENCE_ADAPTER: 'memory',
      ASSURAPAY_FLOW_RELAY_DISABLED: 'true',
      PAYMENT_MODE: 'sandbox',
      LIVE_PAYMENTS_ENABLED: 'false',
      NEXT_TELEMETRY_DISABLED: '1',
      SUPABASE_URL: '',
      SUPABASE_PROJECT_REF: '',
      DATABASE_URL: '',
      ASSURAPAY_HOSTED_DATABASE_URL: '',
      PAYSTACK_SECRET_KEY: '',
      ASSURAPAY_WORKSPACE_AI_APPROVAL: '',
    },
  },
});
