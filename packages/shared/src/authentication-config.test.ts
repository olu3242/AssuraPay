import { describe, expect, it } from 'vitest';
import { authenticationConfigurationReadiness, loadSupabaseAuthenticationConfig } from './authentication-config';
const base = { VERCEL_ENV: 'preview', SUPABASE_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic' };
describe('one authentication environment contract', () => {
  it('accepts inherited canonical values without branch overrides or optional providers', () => {
    expect(authenticationConfigurationReadiness(base).ready).toBe(true);
    expect(loadSupabaseAuthenticationConfig(base).url).toBe(base.SUPABASE_URL);
  });
  it.each([
    [{ SUPABASE_URL: '' }, 'AUTH_CONFIG_URL_REQUIRED'],
    [{ SUPABASE_URL: 'https://user:secret@example.test/' }, 'AUTH_CONFIG_URL_INVALID'],
    [{ SUPABASE_PUBLISHABLE_KEY: '' }, 'AUTH_CONFIG_KEY_REQUIRED'],
    [{ SUPABASE_PUBLISHABLE_KEY: 'sb_secret_private' }, 'AUTH_CONFIG_KEY_INVALID'],
    [{ SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co' }, 'SUPABASE_PROJECT_MISMATCH'],
    [{ VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_other' }, 'SUPABASE_PUBLIC_KEY_ALIAS_MISMATCH'],
    [{ ASSURAPAY_DATABASE_URL: 'postgres://app:secret@db.aaaaaaaaaaaaaaaaaaaa.supabase.co/postgres' }, 'SUPABASE_DATABASE_PROJECT_MISMATCH'],
  ])('refuses invalid effective configuration with a sanitized reason', (change, code) => {
    expect(authenticationConfigurationReadiness({ ...base, ...change })).toEqual({ ready: false, code });
    expect(JSON.stringify(authenticationConfigurationReadiness({ ...base, ...change }))).not.toMatch(/sb_secret_private|postgres:\/\/|user:secret/);
  });
});
