import { describe, expect, it } from 'vitest';
import { integrationReadiness } from './integration-readiness';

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
});
