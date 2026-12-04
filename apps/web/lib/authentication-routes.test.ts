import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ login: vi.fn(), signUp: vi.fn() }));
vi.mock('./trust-app', () => ({ trust: { identity: { login: mocks.login } }, supabaseAuthentication: { signUp: mocks.signUp }, errorResponse: () => Response.json({ error: 'AUTHENTICATION_DENIED' }, { status: 401 }) }));
import { POST as login } from '../app/api/v1/auth/login/route';
import { POST as register } from '../app/api/v1/auth/register/route';

const request = (path: string, body: unknown) => new Request(`https://app.example.test/api/v1/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('credential authentication routes', () => {
  beforeEach(() => vi.resetAllMocks());
  it('refuses cross-origin login and registration without calling the provider', async () => {
    for (const handler of [login, register]) {
      const incoming = request('login', { email: 'owner@example.test', password: 'credential-test-password', displayName: 'Owner' });
      incoming.headers.set('origin', 'https://other.example.test');
      expect((await handler(incoming)).status).toBe(403);
    }
    expect(mocks.login).not.toHaveBeenCalled();
    expect(mocks.signUp).not.toHaveBeenCalled();
  });
  it('refuses an email-only login before calling the identity engine', async () => {
    const response = await login(request('login', { email: 'owner@example.test' }));
    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(mocks.login).not.toHaveBeenCalled();
  });
  it('sets a secure, non-cacheable application cookie only after verified login', async () => {
    mocks.login.mockResolvedValue({ session: { id: 'session', sessionTokenHash: 'private-digest', expiresAt: new Date(Date.now() + 3600_000).toISOString() } });
    const response = await login(request('login', { email: 'owner@example.test', password: 'credential-test-password' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).not.toContain('private-digest');
    expect(mocks.login).toHaveBeenCalledWith(expect.objectContaining({ password: 'credential-test-password' }));
  });
  it('does not set a session cookie after provider rejection', async () => {
    mocks.login.mockRejectedValue(new Error('AUTHENTICATION_DENIED'));
    expect((await login(request('login', { email: 'owner@example.test', password: 'wrong' }))).headers.get('set-cookie')).toBeNull();
  });
  it('registers through the provider without exposing a verification token', async () => {
    mocks.signUp.mockResolvedValue(undefined);
    const response = await register(request('register', { email: 'owner@example.test', password: 'credential-test-password', displayName: 'Owner' }));
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ verificationRequired: true });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(mocks.signUp).toHaveBeenCalledOnce();
  });
});
