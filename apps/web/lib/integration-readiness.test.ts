import { describe, expect, it } from 'vitest';
import { coreReadiness, integrationReadiness } from './integration-readiness';

describe('deployment readiness is explicit about external configuration', () => {
  it('does not call a durable deployment ready with no authentication configuration', () => {
    expect(integrationReadiness({}, true).ready).toBe(false);
    expect(integrationReadiness({}, false).code).toBe('DEVELOPMENT_CONFIGURATION');
  });
  it('does not treat a project URL alone as a configured authentication provider', () => {
    expect(integrationReadiness({ SUPABASE_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co' }, true)).toEqual({ ready: false, code: 'AUTHENTICATION_PROVIDER_UNCONFIGURED' });
  });
  it('rejects a hosted deployment with mismatched project aliases before provider readiness', () => {
    expect(integrationReadiness({ VERCEL_ENV: 'preview', SUPABASE_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co', VITE_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' }, true)).toEqual({ ready: false, code: 'AUTHENTICATION_CONFIGURATION_REQUIRED' });
  });
  it('keeps optional Paystack and Resend credentials separate from core authentication readiness', () => {
    const env = { SUPABASE_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', SUPABASE_PROJECT_REF: 'gpqetmxkwrgntbfoyabr', IDENTITY_ASSERTION_KEYS: 'test:' + 'a'.repeat(48), IDENTITY_ASSERTION_ACTIVE_KEY_ID: 'test', IDENTITY_ASSERTION_ISSUER: 'test-identity', IDENTITY_ASSERTION_AUDIENCE: 'test-web', PAYMENT_MODE: 'sandbox', PAYMENT_PROVIDER: 'paystack', EMAIL_PROVIDER: 'resend' };
    expect(coreReadiness(env, true).ready).toBe(true);
    expect(integrationReadiness(env, true)).toEqual({ ready: false, code: 'PAYSTACK_SANDBOX_KEY_REQUIRED' });
    expect(integrationReadiness({ ...env, PAYSTACK_SECRET_KEY: 'sk_test_fixture' }, true)).toEqual({ ready: false, code: 'RESEND_CONFIGURATION_REQUIRED' });
    expect(coreReadiness({ ...env, LIVE_PAYMENTS_ENABLED: 'true' }, true).ready).toBe(false);
  });
});
