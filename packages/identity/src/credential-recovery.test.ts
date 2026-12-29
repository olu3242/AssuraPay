import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { IdentityService, type AuthenticationProof, type UserIdentity } from './index';

const proof = (): AuthenticationProof => ({ provider: 'supabase', subject: 'recovery-user', email: 'owner@example.test', emailVerified: true, expiresAt: new Date(Date.now() + 3600000).toISOString() });
const login = { email: 'owner@example.test', password: 'old-credential-for-test', rawSessionToken: 'old-local-session', correlationId: 'recovery-test' };
function fixture() {
  const store = new InMemoryTrustStore();
  const authentication = { authenticate: vi.fn().mockResolvedValue(proof()), verifyAccessToken: vi.fn().mockResolvedValue(proof()) };
  return { store, authentication, service: new IdentityService(store, authentication) };
}

describe('verified credential recovery', () => {
  it('revokes all local sessions, consumes a digest once and grants no membership', async () => {
    const { store, service } = fixture();
    await service.login(login);
    const request = { accessToken: 'provider-recovery-proof', correlationId: 'recovery' };
    const operation = await service.beginCredentialRecovery(request);
    await expect(service.resolveSession(login.rawSessionToken)).rejects.toThrow('SESSION_INVALID');
    await expect(service.login({ ...login, rawSessionToken: 'pending-session' })).rejects.toThrow('AUTHENTICATION_DENIED');
    await service.completeCredentialRecovery({ ...operation, correlationId: 'completed' });
    await service.login({ ...login, rawSessionToken: 'new-session', password: 'new-credential-for-test' });
    await expect(service.beginCredentialRecovery(request)).rejects.toThrow('AUTHENTICATION_DENIED');
    expect(await store.list('identities')).toHaveLength(1);
    expect(await store.list('memberships')).toEqual([]);
    const persistence = JSON.stringify({ users: await store.list('identities'), audit: await store.list('auditRecords') });
    expect(persistence).not.toContain(request.accessToken);
    expect(persistence).not.toContain(login.password);
  });
  it('refuses a password proof that began before a reset completed, including identical clock ticks', async () => {
    const { service, authentication } = fixture();
    await service.login(login);
    let releaseProof!: (value: AuthenticationProof) => void;
    let started!: () => void;
    const called = new Promise<void>(resolve => { started = resolve; });
    authentication.authenticate.mockImplementationOnce(() => { started(); return new Promise(resolve => { releaseProof = resolve; }); });
    const stale = service.login({ ...login, rawSessionToken: 'racing-old-session' });
    await called;
    const operation = await service.beginCredentialRecovery({ accessToken: 'recovery-proof', correlationId: 'reset' });
    await service.completeCredentialRecovery({ ...operation, correlationId: 'reset-complete' });
    releaseProof(proof());
    await expect(stale).rejects.toThrow('AUTHENTICATION_DENIED');
  });
  it('keeps a failed or interrupted provider reset pending and requires its matching operation', async () => {
    const { service, store } = fixture();
    await service.login(login);
    const operation = await service.beginCredentialRecovery({ accessToken: 'recovery-proof', correlationId: 'reset' });
    await expect(service.completeCredentialRecovery({ ...operation, operationId: 'unrelated', correlationId: 'forged' })).rejects.toThrow('AUTHENTICATION_DENIED');
    expect((await store.list<UserIdentity>('identities'))[0].credentialResetOperationId).toBe(operation.operationId);
    await expect(service.login(login)).rejects.toThrow('AUTHENTICATION_DENIED');
  });
  it('refuses invalid provider proof before any recovery state is written', async () => {
    const { service, authentication, store } = fixture();
    authentication.verifyAccessToken.mockRejectedValue(new Error('AUTHENTICATION_DENIED'));
    await expect(service.beginCredentialRecovery({ accessToken: 'forged', correlationId: 'denied' })).rejects.toThrow('AUTHENTICATION_DENIED');
    expect(await store.list('identities')).toEqual([]);
  });
});
