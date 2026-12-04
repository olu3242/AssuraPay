import { defineConfig, devices } from '@playwright/test';

/** UI preview only. This deliberately makes no authenticated, durable or live-provider claim. */
export default defineConfig({
  testDir: './e2e', testMatch: 'browser-lifecycle-preview.spec.ts', workers: 1, timeout: 90_000,
  expect: { timeout: 30_000 },
  use: { baseURL: 'http://localhost:3019', ...devices['Desktop Chrome'], channel: 'chrome', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: {
    command: 'pnpm exec next dev apps/web --hostname 127.0.0.1 --port 3019',
    url: 'http://localhost:3019/contracts', timeout: 180_000, reuseExistingServer: false,
    env: { NODE_ENV: 'development', ASSURAPAY_DEPLOYMENT: 'development', ASSURAPAY_PERSISTENCE_ADAPTER: 'memory', ASSURAPAY_FLOW_RELAY_DISABLED: 'true', NEXT_TELEMETRY_DISABLED: '1' },
  },
});
