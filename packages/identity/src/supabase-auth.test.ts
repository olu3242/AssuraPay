import { describe, expect, it, vi } from 'vitest';
import { SupabaseAuthenticationProvider } from './supabase-auth';

const environment = () => ({ SUPABASE_URL: 'https://identity.example.test', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_contract_test', APP_BASE_URL: 'https://app.example.test' });
const payload = () => ({ access_token: 'provider-token', refresh_token: 'refresh-value', expires_in: 3600, user: { id: 'subject-1', email: 'owner@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' } });

describe('Supabase authentication HTTP contract', () => {
  it('requests recovery only to the configured application and exchanges a recovery-specific proof', async () => {
    const transport = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ access_token: 'server-only-token' }));
    const provider = new SupabaseAuthenticationProvider(() => ({ ...environment(), APP_BASE_URL: 'https://app.example.test' }), transport);
    await provider.requestPasswordRecovery(' OWNER@example.test ');
    const url = new URL(String(transport.mock.calls[0][0]));
    expect(url.searchParams.get('redirect_to')).toBe('https://app.example.test/auth/recovery');
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual({ email: 'owner@example.test' });
    await provider.exchangeRecoveryProof('a'.repeat(64));
    expect(JSON.parse(String(transport.mock.calls[1][1]?.body))).toEqual({ token_hash: 'a'.repeat(64), type: 'recovery' });
  });
  it('verifies access tokens upstream before using their subject or expiry', async () => {
    const claims = { sub: 'subject-1', exp: Math.floor(Date.now() / 1000) + 600 };
    const accessToken = 'header.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature';
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload().user));
    const provider = new SupabaseAuthenticationProvider(environment, transport);
    expect(await provider.verifyAccessToken({ accessToken })).toMatchObject({ subject: 'subject-1', emailVerified: true });
    expect(transport.mock.calls[0][1]).toMatchObject({ method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer ' + accessToken }) });
    const denied = new SupabaseAuthenticationProvider(environment, vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 })));
    await expect(denied.verifyAccessToken({ accessToken })).rejects.toThrow('AUTHENTICATION_DENIED');
  });
  it('verifies a password through the configured provider and returns no provider tokens', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload()));
    const provider = new SupabaseAuthenticationProvider(environment, transport);
    const proof = await provider.authenticate({ email: ' OWNER@example.test ', password: 'a-real-test-password' });
    expect(proof).toMatchObject({ provider: 'supabase', subject: 'subject-1', emailVerified: true });
    expect(JSON.stringify(proof)).not.toMatch(/provider-token|refresh-value|a-real-test-password/);
    expect(transport).toHaveBeenCalledWith('https://identity.example.test/auth/v1/token?grant_type=password', expect.objectContaining({ method: 'POST', cache: 'no-store', redirect: 'error', body: JSON.stringify({ email: 'owner@example.test', password: 'a-real-test-password' }) }));
  });

  it('fails closed for invalid credentials, rate limits, outages and malformed responses', async () => {
    for (const [status, code] of [[400, 'AUTHENTICATION_DENIED'], [429, 'AUTHENTICATION_RATE_LIMITED'], [503, 'AUTHENTICATION_PROVIDER_UNAVAILABLE']] as const) {
      const provider = new SupabaseAuthenticationProvider(environment, vi.fn<typeof fetch>().mockResolvedValue(new Response('private-provider-detail', { status })));
      await expect(provider.authenticate({ email: 'owner@example.test', password: 'test-password' })).rejects.toThrow(code);
    }
    const provider = new SupabaseAuthenticationProvider(environment, vi.fn<typeof fetch>().mockRejectedValue(new Error('private-network-detail')));
    await expect(provider.authenticate({ email: 'owner@example.test', password: 'test-password' })).rejects.toThrow(/^AUTHENTICATION_PROVIDER_UNAVAILABLE$/);
    const malformed = new SupabaseAuthenticationProvider(environment, vi.fn<typeof fetch>().mockResolvedValue(Response.json(null)));
    await expect(malformed.authenticate({ email: 'owner@example.test', password: 'test-password' })).rejects.toThrow('AUTHENTICATION_PROVIDER_UNAVAILABLE');
  });

  it('rejects unconfirmed email, substituted identities and invalid expiry', async () => {
    for (const change of [{ user: { ...payload().user, email_confirmed_at: null } }, { user: { ...payload().user, email: 'other@example.test' } }, { expires_in: 0 }, { access_token: '' }]) {
      const provider = new SupabaseAuthenticationProvider(environment, vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...payload(), ...change })));
      await expect(provider.authenticate({ email: 'owner@example.test', password: 'test-password' })).rejects.toThrow('AUTHENTICATION_DENIED');
    }
  });

  it('rejects missing configuration and insecure or privileged configuration before making a request', async () => {
    for (const env of [{}, { ...environment(), SUPABASE_URL: 'http://identity.example.test' }, { ...environment(), SUPABASE_PUBLISHABLE_KEY: 'sb_secret_wrong-key' }]) {
      const transport = vi.fn<typeof fetch>();
      await expect(new SupabaseAuthenticationProvider(() => env, transport).authenticate({ email: 'owner@example.test', password: 'test-password' })).rejects.toThrow('AUTHENTICATION_PROVIDER_UNCONFIGURED');
      expect(transport).not.toHaveBeenCalled();
    }
  });

  it('delegates signup to Supabase without returning confirmation or session tokens', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload()));
    expect(await new SupabaseAuthenticationProvider(environment, transport).signUp({ email: 'owner@example.test', password: 'test-password', displayName: 'Owner' })).toBeUndefined();
    const url = new URL(String(transport.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe('https://identity.example.test/auth/v1/signup');
    expect(url.searchParams.get('redirect_to')).toBe('https://app.example.test/auth/sign-in');
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual({ email: 'owner@example.test', password: 'test-password', data: { display_name: 'Owner' } });
  });
  it('uses one server-configured origin for signup and recovery, including isolated localhost HTTP', async () => {
    const transport = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({}));
    const provider = new SupabaseAuthenticationProvider(() => ({ ...environment(), APP_BASE_URL: 'http://localhost:3125' }), transport);
    await provider.signUp({ email: 'owner@example.test', password: 'test-password', displayName: 'Owner' });
    await provider.requestPasswordRecovery('owner@example.test');
    expect(transport.mock.calls.map(call => new URL(String(call[0])).searchParams.get('redirect_to'))).toEqual(['http://localhost:3125/auth/sign-in', 'http://localhost:3125/auth/recovery']);
  });
  it('refuses absent or unsafe canonical return origins before contacting the provider', async () => {
    for (const origin of [undefined, '', 'http://app.example.test', 'https://user:private@app.example.test', 'https://app.example.test/path', 'https://app.example.test?next=private', 'https://app.example.test#private', 'https://app.example.test?', 'https://app.example.test#']) {
      const transport = vi.fn<typeof fetch>();
      const provider = new SupabaseAuthenticationProvider(() => ({ ...environment(), APP_BASE_URL: origin, ASSURAPAY_APP_URL: 'https://legacy.example.test' }), transport);
      await expect(provider.signUp({ email: 'owner@example.test', password: 'test-password', displayName: 'Owner' })).rejects.toThrow('AUTHENTICATION_PROVIDER_UNCONFIGURED');
      await expect(provider.requestPasswordRecovery('owner@example.test')).rejects.toThrow('AUTHENTICATION_PROVIDER_UNCONFIGURED');
      expect(transport).not.toHaveBeenCalled();
    }
  });
  it('does not accept a caller-supplied signup redirect in place of the canonical origin', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}));
    const input = { email: 'owner@example.test', password: 'test-password', displayName: 'Owner', redirectTo: 'https://untrusted.example.test', returnUrl: 'https://untrusted.example.test' };
    await new SupabaseAuthenticationProvider(environment, transport).signUp(input);
    const url = new URL(String(transport.mock.calls[0][0]));
    expect(url.searchParams.get('redirect_to')).toBe('https://app.example.test/auth/sign-in');
    expect(String(transport.mock.calls[0][1]?.body)).not.toContain('untrusted.example.test');
  });
  it('rejects mixed project aliases before transmitting credentials', async () => {
    const transport=vi.fn<typeof fetch>();
    const env={...environment(),SUPABASE_PROJECT_REF:'gpqetmxkwrgntbfoyabr',SUPABASE_URL:'https://gpqetmxkwrgntbfoyabr.supabase.co',VITE_SUPABASE_URL:'https://otherproject.supabase.co'};
    await expect(new SupabaseAuthenticationProvider(()=>env,transport).authenticate({email:'owner@example.test',password:'test-password'})).rejects.toThrow('AUTHENTICATION_PROVIDER_UNCONFIGURED');
    expect(transport).not.toHaveBeenCalled();
  });
});
