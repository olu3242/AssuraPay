import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, PostgresTrustStore, withTrustScope } from '@assurapay/database';
import { createTestDatabaseInstance, migrationsDirectory, type TestDatabase } from './index';
import type { AuthenticationMethod, UserSession, AuditRecord, RequestContext, TrustPersistence } from '@assurapay/shared';
import { PermissionService, PlatformAdministrationService, type PlatformAdministrationIdentity } from '@assurapay/permissions';

describe('durable platform administration independent verification', () => {
  let database: TestDatabase;
  let role: string;
  beforeAll(async () => {
    database = await createTestDatabaseInstance();
    await applyMigrations(database.sql, migrationsDirectory());
    role = await database.provisionProbeRole!();
    if (!/^probe_db_[a-z0-9]+$/.test(role)) throw new Error('PLATFORM_TEST_ROLE_INVALID');
  }, 120_000);
  afterAll(async () => { await database?.dispose(); }, 120_000);

  async function run<T>(actorId: string, work: (store: TrustPersistence, backendPid: number) => Promise<T>): Promise<T> {
    return withTrustScope({ actorId }, () => database.sql.begin(async sql => {
      await sql.unsafe(`SET LOCAL ROLE "${role}"`);
      const [backend] = await sql<{ pid: number }[]>`SELECT pg_backend_pid()::int AS pid`;
      return work(new PostgresTrustStore(sql, { withinTransaction: true }), backend.pid);
    }));
  }

  async function fixture() {
    const id = randomUUID(), now = new Date().toISOString();
    const identity: PlatformAdministrationIdentity & { preservedServerField: string } = {
      id, tenantNeutralSubjectId: randomUUID(), email: `${id}@example.test`, displayName: 'Synthetic operator target', status: 'ACTIVE',
      primaryAuthenticationMethod: 'PASSWORD', identityAssuranceLevel: 'IAL1_BASIC', emailVerifiedAt: now, credentialEpoch: 7,
      preservedServerField: 'must-survive-administration', createdAt: now, updatedAt: now, version: 4,
    };
    const method: AuthenticationMethod = { id: randomUUID(), userId: id, methodType: 'PASSWORD', provider: 'supabase',
      providerSubjectReference: createHash('sha256').update(randomUUID()).digest('hex'), status: 'VERIFIED', verifiedAt: now, createdAt: now, updatedAt: now };
    const session: UserSession = { id: randomUUID(), userId: id, authenticationMethodId: method.id, sessionTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      identityAssuranceLevel: 'IAL1_BASIC', issuedAt: now, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), lastSeenAt: now, status: 'ACTIVE', createdAt: now };
    await run(id, async store => { await store.append('identities', identity); await store.append('authenticationMethods', method); await store.append('sessions', session); });
    const context: RequestContext = { actorUserId: id, sessionId: session.id, identityAssuranceLevel: 'IAL1_BASIC', memberships: [], correlationId: randomUUID() };
    const operator = { userId: id, grantedBy: `synthetic-operator-${id}`, authorizationReference: `owner-request:${id}`, correlationId: randomUUID() };
    return { identity, method, session, context, operator };
  }

  it('persists one assignment and audit across concurrent backends without creating workspace or financial authority', async () => {
    const { identity, session, context, operator } = await fixture();
    const backends = new Set<number>();
    const outcomes = await Promise.all(Array.from({ length: 4 }, () => run(identity.id, async (store, pid) => {
      backends.add(pid); return new PlatformAdministrationService(store).provisionForOperator(operator);
    })));
    expect(backends.size).toBeGreaterThan(1);
    expect(outcomes.filter(row => row.created)).toHaveLength(1);
    expect(new Set(outcomes.map(row => row.assignment.id)).size).toBe(1);
    const persisted = await run(identity.id, async store => {
      const current = (await store.list<PlatformAdministrationIdentity & { preservedServerField: string }>('identities')).find(row => row.id === identity.id)!;
      expect(current.credentialEpoch).toBe(7); expect(current.preservedServerField).toBe(identity.preservedServerField);
      expect(current.createdAt).toBe(identity.createdAt); expect(current.version).toBe(identity.version + 1);
      expect(await store.list<UserSession>('sessions')).toEqual([session]);
      expect(await store.list('memberships')).toEqual([]); expect(await store.list('permissionGrants')).toEqual([]);
      expect(await new PlatformAdministrationService(store).require(context)).toMatchObject({ isPlatformAdmin: true, assignmentId: outcomes[0].assignment.id });
      for (const permission of ['roles:assign', 'payment-instructions:submit', 'release-requests:evaluate', 'certification-requests:decide']) {
        const businessContext = { ...context, tenantId: 'unrelated-tenant', activeWorkspaceId: 'unrelated-workspace', memberships: ['unrelated-workspace'] };
        expect((await new PermissionService(store).evaluate(businessContext, permission)).allowed).toBe(false);
      }
      return current;
    });
    expect(persisted.platformAdministration?.id).toBe(outcomes[0].assignment.id);
    const audits = await run(operator.grantedBy, store => store.list<AuditRecord>('auditRecords'));
    expect(audits.filter(row => row.eventType === 'PlatformAdministratorGranted' && row.aggregateId === identity.id)).toHaveLength(1);
  });

  it('serializes with an independent canonical credential-epoch writer and preserves both updates', async () => {
    const { identity, operator } = await fixture();
    let releaseWriter!: () => void, announceWriter!: () => void, announceGrant!: (pid: number) => void;
    const writerHeld = new Promise<void>(resolve => { announceWriter = resolve; });
    const writerRelease = new Promise<void>(resolve => { releaseWriter = resolve; });
    const grantStarted = new Promise<number>(resolve => { announceGrant = resolve; });
    const writer = run(identity.id, async store => {
      const current = (await store.list<PlatformAdministrationIdentity>('identities')).find(row => row.id === identity.id)!;
      announceWriter(); await writerRelease;
      await store.replace('identities', { ...current, credentialEpoch: 8, credentialsChangedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: current.version + 1 });
    });
    await writerHeld;
    const grant = run(identity.id, async (store, pid) => { announceGrant(pid); return new PlatformAdministrationService(store).provisionForOperator(operator); });
    try {
      const pid = await grantStarted;
      let waiting = false;
      const until = Date.now() + 5_000;
      while (!waiting && Date.now() < until) {
        const [locks] = await database.sql<{ waiting: boolean }[]>`SELECT EXISTS(SELECT 1 FROM pg_locks WHERE pid=${pid} AND locktype='advisory' AND NOT granted) AS waiting`;
        waiting = locks.waiting;
        if (!waiting) await new Promise(resolve => setTimeout(resolve, 20));
      }
      expect(waiting).toBe(true);
    } finally { releaseWriter(); }
    const [, outcome] = await Promise.all([writer, grant]);
    expect(outcome.created).toBe(true);
    await run(identity.id, async store => {
      const current = (await store.list<PlatformAdministrationIdentity>('identities')).find(row => row.id === identity.id)!;
      expect(current.credentialEpoch).toBe(8); expect(current.credentialsChangedAt).toBeTruthy();
      expect(current.platformAdministration?.id).toBe(outcome.assignment.id); expect(current.version).toBe(identity.version + 2);
    });
  });

  it('refuses revoked sessions, revoked provider bindings and another principal after a durable grant', async () => {
    const { identity, method, session, context, operator } = await fixture();
    await run(identity.id, store => new PlatformAdministrationService(store).provisionForOperator(operator));
    await run(identity.id, async store => {
      await store.replace('sessions', { ...session, status: 'REVOKED', revokedAt: new Date().toISOString() });
      expect((await new PlatformAdministrationService(store).status(context)).isPlatformAdmin).toBe(false);
      await store.replace('sessions', session); await store.replace('authenticationMethods', { ...method, status: 'REVOKED' });
      await expect(new PlatformAdministrationService(store).require(context)).rejects.toThrow('PLATFORM_ADMIN_REQUIRED');
      expect(await store.list('permissionGrants')).toEqual([]);
    });
    await run('unrelated-principal', async store => {
      expect((await new PlatformAdministrationService(store).status({ ...context, actorUserId: 'unrelated-principal' })).isPlatformAdmin).toBe(false);
    });
  });
});
