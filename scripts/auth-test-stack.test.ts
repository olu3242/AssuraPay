import { describe, expect, it } from 'vitest';
import { authTestConfiguration, isolatedAuthEnvironment } from './auth-test-stack.mjs';

describe('isolated authentication certification environment', () => {
  it('keeps confirmation and TLS enabled and confines redirects to test app origins', () => {
    const config = authTestConfiguration('/certs');
    expect(config).toContain('enable_confirmations = true');
    expect(config).toContain('[api.tls]\nenabled = true');
    expect(config).not.toMatch(/supabase\.co|vercel\.app/);
  });
  it('rejects hosted endpoints and privileged keys rather than repurposing customer Auth', () => {
    for (const status of [{ API_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co', PUBLISHABLE_KEY: 'sb_publishable_test' }, { API_URL: 'http://localhost:60211', PUBLISHABLE_KEY: 'sb_publishable_test' }, { API_URL: 'https://localhost:60211', PUBLISHABLE_KEY: 'sb_secret_rejected' }])
      expect(() => isolatedAuthEnvironment(status, { NODE_ENV: 'test' })).toThrow('ISOLATED_AUTH_CONFIGURATION_REQUIRED');
  });
  it('replaces inherited cloud aliases and keeps real provider execution unavailable', () => {
    const env = isolatedAuthEnvironment({ API_URL: 'https://localhost:60211', PUBLISHABLE_KEY: 'sb_publishable_test' }, { NODE_ENV: 'test', SUPABASE_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co', VERCEL_ENV: 'preview', LIVE_PAYMENTS_ENABLED: 'true' });
    expect(env.SUPABASE_URL).toBe('https://localhost:60211');
    expect(env.SUPABASE_PROJECT_REF).toBe('');
    expect(env.VERCEL_ENV).toBe('');
    expect(env.LIVE_PAYMENTS_ENABLED).toBe('false');
  });
});
