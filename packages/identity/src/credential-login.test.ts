import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import {
  IdentityService,
  type AuthenticationProof,
  type UserIdentity,
  type UserSession,
} from './index';

const input = {
  email: 'owner@example.test',
  password: 'credential-test-password',
  rawSessionToken: 'application-token',
  correlationId: 'credential-login',
};
const proof = (): AuthenticationProof => ({
  provider: 'supabase',
  subject: 'provider-subject',
  email: input.email,
  emailVerified: true,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
});

describe('credential-backed session issuance', () => {
  it('serializes first sign-ins and follows the verified provider subject through an email change', async () => {
    const store = new InMemoryTrustStore();
    let verified = proof();
    const service = new IdentityService(store, {
      authenticate: async () => verified,
    });
    const sessions = await Promise.all([
      service.login(input),
      service.login({ ...input, rawSessionToken: 'another-token' }),
    ]);
    expect(sessions[0].session.userId).toBe(sessions[1].session.userId);
    verified = { ...verified, email: 'changed@example.test' };
    const changed = await service.login({ ...input, email: verified.email });
    expect(changed.session.userId).toBe(sessions[0].session.userId);
    expect(await store.list('identities')).toHaveLength(1);
    expect(await store.list('authenticationMethods')).toHaveLength(1);
    expect(await store.list('memberships')).toEqual([]);
  });
  it('refuses a provider email change that collides with another identity', async () => {
    const store = new InMemoryTrustStore();
    let verified = proof();
    const service = new IdentityService(store, {
      authenticate: async () => verified,
    });
    const original = await service.login(input);
    const other = await service.register({
      email: 'other@example.test',
      displayName: 'Other',
      correlationId: 'other',
    });
    verified = { ...verified, email: other.identity.email };
    await expect(
      service.login({ ...input, email: verified.email }),
    ).rejects.toThrow('AUTHENTICATION_DENIED');
    expect(
      (await store.list<UserIdentity>('identities')).find(
        (row) => row.id === original.session.userId,
      )?.email,
    ).toBe(input.email);
  });
  it('denies email-only login and unavailable verifiers without writing a session', async () => {
    const store = new InMemoryTrustStore();
    await expect(new IdentityService(store).login(input)).rejects.toThrow(
      'AUTHENTICATION_DENIED',
    );
    const authenticate = vi.fn().mockResolvedValue(proof());
    await expect(
      new IdentityService(store, { authenticate }).login({
        ...input,
        password: undefined,
      }),
    ).rejects.toThrow('AUTHENTICATION_DENIED');
    expect(authenticate).not.toHaveBeenCalled();
    expect(await store.list('sessions')).toEqual([]);
    expect(await store.list('auditRecords')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ eventType: 'AuthenticationFailed' }),
      ]),
    );
  });

  it('provisions a confirmed identity with basic assurance, persists no password, and caps session expiry', async () => {
    const store = new InMemoryTrustStore();
    const verified = proof();
    const service = new IdentityService(store, {
      authenticate: async () => verified,
    });
    const { session } = await service.login(input);
    expect(session.expiresAt).toBe(verified.expiresAt);
    expect(session.identityAssuranceLevel).toBe('IAL1_BASIC');
    expect((await service.resolveSession(input.rawSessionToken)).id).toBe(
      session.id,
    );
    const state = JSON.stringify(
      await Promise.all(
        [
          'identities',
          'authenticationMethods',
          'sessions',
          'auditRecords',
          'outboxEvents',
        ].map((name) => store.list(name)),
      ),
    );
    expect(state).not.toContain(input.password);
    expect(state).not.toContain(input.rawSessionToken);
    expect(state).not.toContain(verified.subject);
  });

  it('refuses provider subject replacement and suspended identities', async () => {
    const store = new InMemoryTrustStore();
    let verified = proof();
    const service = new IdentityService(store, {
      authenticate: async () => verified,
    });
    await service.login(input);
    verified = { ...verified, subject: 'replacement-subject' };
    await expect(service.login(input)).rejects.toThrow('AUTHENTICATION_DENIED');
    verified = proof();
    const user = (await store.list<UserIdentity>('identities'))[0];
    await store.replace('identities', { ...user, status: 'SUSPENDED' });
    await expect(service.login(input)).rejects.toThrow('AUTHENTICATION_DENIED');
    expect(await store.list('sessions')).toHaveLength(1);
  });

  it('refuses sessions issued by the historical deterministic method', async () => {
    const store = new InMemoryTrustStore();
    const service = new IdentityService(store, {
      authenticate: async () => proof(),
    });
    const { session } = await service.login(input);
    const legacy = await service.registerAuthenticationMethod(session.userId, {
      methodType: 'PASSWORDLESS_EMAIL',
      provider: 'deterministic',
      providerSubjectReference: input.email,
    });
    await store.replace<UserSession>('sessions', {
      ...session,
      authenticationMethodId: legacy.id,
    });
    await expect(service.resolveSession(input.rawSessionToken)).rejects.toThrow(
      'SESSION_INVALID',
    );
  });

  it('refuses expired, unverified and mismatched proofs without provisioning an identity', async () => {
    for (const change of [
      { expiresAt: 'invalid' },
      { expiresAt: '2020-01-01' },
      { emailVerified: false },
      { email: 'other@example.test' },
    ]) {
      const store = new InMemoryTrustStore();
      const service = new IdentityService(store, {
        authenticate: async () => ({ ...proof(), ...change }),
      });
      await expect(service.login(input)).rejects.toThrow(
        'AUTHENTICATION_DENIED',
      );
      expect(await store.list('identities')).toEqual([]);
    }
  });
});
