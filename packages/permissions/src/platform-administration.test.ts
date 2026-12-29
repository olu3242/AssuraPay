import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { AuthenticationMethod, UserSession, RequestContext } from '@assurapay/shared';
import { PERMISSION_CATALOGUE, PermissionService, requireRole } from './index';
import { PlatformAdministrationService, type PlatformAdministrationIdentity } from './platform-administration';

const context: RequestContext = { actorUserId: 'existing-user', sessionId: 'verified-session', identityAssuranceLevel: 'IAL1_BASIC', memberships: [], correlationId: 'platform-check' };
const operator = { userId: context.actorUserId, grantedBy: 'approved-operator', authorizationReference: 'owner-request-platform-administration', correlationId: 'operator-grant' };
async function fixture() {
  const store = new InMemoryTrustStore();
  const now = new Date().toISOString();
  const identity: PlatformAdministrationIdentity & { preservedExtension: string } = { id: context.actorUserId, tenantNeutralSubjectId: 'canonical-subject', email: 'owner@example.test', displayName: 'Owner', status: 'ACTIVE', primaryAuthenticationMethod: 'PASSWORDLESS_EMAIL', identityAssuranceLevel: 'IAL1_BASIC', emailVerifiedAt: now, credentialEpoch: 7, preservedExtension: 'existing-server-data', createdAt: now, updatedAt: now, version: 4 };
  const method: AuthenticationMethod = { id: 'verified-method', userId: identity.id, methodType: 'PASSWORD', provider: 'supabase', providerSubjectReference: createHash('sha256').update('provider-subject').digest('hex'), status: 'VERIFIED', verifiedAt: now, createdAt: now, updatedAt: now };
  const session: UserSession = { id: context.sessionId, userId: identity.id, authenticationMethodId: method.id, sessionTokenHash: 'existing-session-digest', identityAssuranceLevel: 'IAL1_BASIC', issuedAt: now, expiresAt: new Date(Date.now() + 3600000).toISOString(), lastSeenAt: now, status: 'ACTIVE', createdAt: now };
  await store.append('identities', identity); await store.append('authenticationMethods', method); await store.append('sessions', session);
  return { store, identity, method, session, service: new PlatformAdministrationService(store) };
}

describe('explicit platform setup administration', () => {
  it('grants once under the canonical identity transaction and preserves identity/session/business facts', async () => {
    const { store, service, identity } = await fixture();
    const outcomes = await Promise.all(Array.from({ length: 4 }, () => service.provisionForOperator(operator)));
    expect(outcomes.filter(row => row.created)).toHaveLength(1);
    expect(new Set(outcomes.map(row => row.assignment.id)).size).toBe(1);
    const [updated] = await store.list<PlatformAdministrationIdentity & { preservedExtension: string }>('identities');
    expect(updated).toMatchObject({ id: identity.id, tenantNeutralSubjectId: identity.tenantNeutralSubjectId, email: identity.email, credentialEpoch: 7, preservedExtension: 'existing-server-data', version: 5 });
    expect(updated.createdAt).toBe(identity.createdAt);
    expect(await service.status(context)).toMatchObject({ isPlatformAdmin: true, role: 'PLATFORM_ADMIN', assignmentId: outcomes[0].assignment.id });
    expect(await store.list('identities')).toHaveLength(1); expect(await store.list('sessions')).toHaveLength(1);
    expect(await store.list('memberships')).toEqual([]); expect(await store.list('permissionGrants')).toEqual([]);
    const audit = await store.list<{ eventType: string; metadata: Record<string, unknown> }>('auditRecords');
    expect(audit).toHaveLength(1); expect(audit[0]).toMatchObject({ eventType: 'PlatformAdministratorGranted', metadata: { role: 'PLATFORM_ADMIN', authorityScope: 'PLATFORM_SETUP_ONLY', businessAuthorityGranted: false } });
  });

  it('never interprets workspace administration, email, or provider metadata as platform authority', async () => {
    const { store, identity, service } = await fixture();
    await store.replace('identities', { ...identity, email: 'platform-owner@example.test', user_metadata: { role: 'PLATFORM_ADMIN' }, app_metadata: { role: 'PLATFORM_ADMIN' } });
    await new PermissionService(store).grant({ ...context, tenantId: 'tenant', activeWorkspaceId: 'workspace', memberships: ['workspace'] }, { userId: identity.id, permissionKey: 'roles:assign', effect: 'ALLOW', scopeType: 'GLOBAL', sourceType: 'ROLE', sourceId: 'WORKSPACE_ADMINISTRATOR', effectiveFrom: '2020-01-01' });
    expect(await service.status(context)).toEqual({ isPlatformAdmin: false, role: null });
    await expect(service.require(context)).rejects.toThrow('PLATFORM_ADMIN_REQUIRED');
    expect(PERMISSION_CATALOGUE.some(row => row.role === 'PLATFORM_ADMIN')).toBe(false);
    expect(() => requireRole('PLATFORM_ADMIN')).toThrow('CATALOGUE_UNKNOWN_ROLE');
  });

  it('does not confer tenant business or financial keys when platform setup is granted', async () => {
    const { store, service } = await fixture(); await service.provisionForOperator(operator);
    const workspace = { ...context, tenantId: 'other-tenant', activeWorkspaceId: 'other-workspace', memberships: ['other-workspace'] };
    for (const permission of ['payment-instructions:submit', 'release-requests:evaluate', 'certification-requests:decide', 'roles:assign', 'contracts:read'])
      expect((await new PermissionService(store).evaluate(workspace, permission)).allowed).toBe(false);
    expect(await store.list('permissionGrants')).toEqual([]); expect(await store.list('memberships')).toEqual([]);
  });

  it('honors assignment revocation and expiry immediately without caching or silent regrant', async () => {
    const { store, service } = await fixture(); const granted = await service.provisionForOperator(operator);
    const [identity] = await store.list<PlatformAdministrationIdentity>('identities');
    await store.replace('identities', { ...identity, platformAdministration: { ...granted.assignment, status: 'REVOKED', revokedAt: new Date().toISOString(), revokedBy: 'operator' } });
    expect((await service.status(context)).isPlatformAdmin).toBe(false);
    await expect(service.provisionForOperator(operator)).rejects.toThrow('PLATFORM_ADMIN_REGRANT_AUTHORIZATION_REQUIRED');
    const renewed = await service.provisionForOperator({ ...operator, authorizationReference: 'separate-explicit-regrant', expiresAt: new Date(Date.now() + 60000).toISOString() });
    expect(renewed.created).toBe(true); expect(renewed.assignment.id).not.toBe(granted.assignment.id);
    vi.useFakeTimers();
    try { vi.setSystemTime(new Date(Date.now() + 120000)); expect((await service.status(context)).isPlatformAdmin).toBe(false); }
    finally { vi.useRealTimers(); }
  });

  it('requires the active context session and its unique verified Supabase binding', async () => {
    const { store, service, method, session } = await fixture(); await service.provisionForOperator(operator);
    expect((await service.status({ ...context, sessionId: 'forged-session' })).isPlatformAdmin).toBe(false);
    await store.replace('sessions', { ...session, expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect((await service.status(context)).isPlatformAdmin).toBe(false);
    await store.replace('sessions', { ...session, status: 'REVOKED' });
    expect((await service.status(context)).isPlatformAdmin).toBe(false);
    await store.replace('sessions', session); await store.replace('authenticationMethods', { ...method, status: 'REVOKED' });
    expect((await service.status(context)).isPlatformAdmin).toBe(false);
    await store.replace('authenticationMethods', method); await store.append('authenticationMethods', { ...method, id: 'ambiguous-binding' });
    expect((await service.status(context)).isPlatformAdmin).toBe(false);
  });

  it('refuses missing, inactive or unverified identities and unattributed operator requests', async () => {
    const { store, service, identity } = await fixture();
    await expect(service.provisionForOperator({ ...operator, userId: 'unknown' })).rejects.toThrow('PLATFORM_ADMIN_IDENTITY_NOT_ELIGIBLE');
    await expect(service.provisionForOperator({ ...operator, authorizationReference: '' })).rejects.toThrow('PLATFORM_ADMIN_AUTHORIZATION_REQUIRED');
    for (const change of [{ status: 'SUSPENDED' as const }, { emailVerifiedAt: undefined }]) {
      await store.replace('identities', { ...identity, ...change });
      await expect(service.provisionForOperator(operator)).rejects.toThrow('PLATFORM_ADMIN_IDENTITY_NOT_ELIGIBLE');
    }
    expect(await store.list('auditRecords')).toEqual([]);
  });

  it('rolls back the privileged identity update when its audit cannot be recorded', async () => {
    const { store, service } = await fixture();
    const audit = vi.spyOn(store, 'audit').mockRejectedValueOnce(new Error('AUDIT_UNAVAILABLE'));
    try { await expect(service.provisionForOperator(operator)).rejects.toThrow('AUDIT_UNAVAILABLE'); }
    finally { audit.mockRestore(); }
    expect((await store.list('identities'))[0]).not.toHaveProperty('platformAdministration');
    expect(await store.list('auditRecords')).toEqual([]);
    expect((await service.status(context)).isPlatformAdmin).toBe(false);
  });
});
