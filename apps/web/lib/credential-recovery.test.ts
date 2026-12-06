import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ recover: vi.fn(), exchange: vi.fn(), update: vi.fn(), begin: vi.fn(), complete: vi.fn() }));
vi.mock('./trust-app', () => ({ supabaseAuthentication: { requestPasswordRecovery: mocks.recover, exchangeRecoveryProof: mocks.exchange, updatePassword: mocks.update }, trust: { identity: { beginCredentialRecovery: mocks.begin, completeCredentialRecovery: mocks.complete } }, errorResponse: () => Response.json({ error: 'AUTHENTICATION_DENIED' }, { status: 401 }) }));
import { credentialRecovery } from './credential-recovery';
const request = (body: unknown) => new Request('https://app.example.test/api/v1/auth/reset-password', { method: 'POST', headers: { Origin: 'https://app.example.test' }, body: JSON.stringify(body) });
describe('credential recovery HTTP boundary', () => {
  beforeEach(() => vi.resetAllMocks());
  it('returns the same recovery acknowledgement without exposing an account or token', async () => {
    const response = await credentialRecovery(request({ email: 'unknown@example.test' }), 'request');
    expect(response.status).toBe(202);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).not.toMatch(/unknown@example|access_token|userId/);
  });
  it('refuses cross-site attempts and invalid passwords before contacting the provider', async () => {
    const incoming = request({ email: 'owner@example.test' }); incoming.headers.set('origin', 'https://attacker.example.test');
    expect((await credentialRecovery(incoming, 'request')).status).toBe(403);
    expect((await credentialRecovery(request({ accessToken: 'proof', password: 'short' }), 'reset')).status).toBe(400);
    expect(mocks.begin).not.toHaveBeenCalled(); expect(mocks.recover).not.toHaveBeenCalled();
  });
  it('changes credentials only after verified proof is consumed and clears the old cookie', async () => {
    mocks.exchange.mockResolvedValue({ accessToken: 'server-only-proof' });
    mocks.begin.mockResolvedValue({ userId: 'canonical-user', operationId: 'reset-operation' });
    const response = await credentialRecovery(request({ tokenHash: 'a'.repeat(64), password: 'new-credential-for-test', userId: 'untrusted-user' }), 'reset');
    expect(response.status).toBe(200);
    expect(mocks.complete).toHaveBeenCalledWith(expect.objectContaining({ userId: 'canonical-user', operationId: 'reset-operation' }));
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await response.text()).not.toMatch(/proof|canonical-user|new-credential/);
  });
  it('does not update a provider password after an invalid or replayed proof', async () => {
    mocks.exchange.mockResolvedValue({ accessToken: 'server-only-proof' });
    mocks.begin.mockRejectedValue(new Error('AUTHENTICATION_DENIED'));
    expect((await credentialRecovery(request({ tokenHash: 'a'.repeat(64), password: 'new-credential-for-test' }), 'reset')).status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled(); expect(mocks.complete).not.toHaveBeenCalled();
  });
});
