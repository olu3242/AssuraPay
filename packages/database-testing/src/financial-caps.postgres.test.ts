import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { applyMigrations, readMigrations, PostgresTrustStore, withTrustScope, type SqlClient } from '@assurapay/database';
import { createTestDatabaseInstance, migrationsDirectory, type TestDatabase } from './index';

// Relational fixtures test invariants below the API. They make no claim of provider confirmation.
let db: TestDatabase;
const tenantId = 'fe-tenant', workspaceId = 'fe-workspace', actorId = 'fe-actor';
const stamp = '2026-12-05T00:00:00.000Z';
const scoped = <T>(work: (store: PostgresTrustStore) => Promise<T>, target = db) => withTrustScope({ tenantId, workspaceId, actorId }, () => work(new PostgresTrustStore(target.sql)));
beforeAll(async () => {
  db = await createTestDatabaseInstance(); await applyMigrations(db.sql, migrationsDirectory());
  await scoped(store => store.append('trustWorkspaces', { id: workspaceId, tenantId, status: 'ACTIVE', version: 1 }));
}, 120000);
afterAll(async () => { if (db) await db.dispose(); });

async function fixture(prefix: string, target = db, invoiceAmount = 100) {
  const k = (id: string) => prefix + '-' + id;
  const rows: [string, Record<string, unknown>][] = [
    ['agreements', { id: k('contract'), contractNumber: k('C'), title: 'Constraint fixture', contractType: 'PROCUREMENT', ownerUserId: actorId, status: 'DRAFT', version: 1, createdAt: stamp }],
    ['performanceBlueprints', { id: k('blueprint'), contractId: k('contract'), contractVersionId: k('version'), agreementIntelligenceVersionId: k('intelligence'), version: 1, status: 'ACTIVE', createdBy: actorId, createdAt: stamp, contentHash: 'test-hash' }],
    ['scopeItems', { id: k('scope'), blueprintId: k('blueprint'), kind: 'INCLUDED', description: 'Constraint fixture', assumptions: [], constraints: [], ownerId: actorId, status: 'DRAFT', createdAt: stamp }],
    ['deliverables', { id: k('deliverable'), blueprintId: k('blueprint'), scopeItemId: k('scope'), title: 'Fixture', quantity: 1, unit: 'item', qualityStandard: 'fixture', ownerId: actorId, dueDate: '2026-12-31', acceptanceCriteria: ['inspection'], evidenceRequirements: ['report'], status: 'DRAFT', createdAt: stamp }],
    ['blueprintMilestones', { id: k('milestone'), blueprintId: k('blueprint'), title: 'Fixture', deliverableIds: [k('deliverable')], startDate: '2026-12-01', dueDate: '2026-12-31', budgetAmountMinor: 300, currency: 'NGN', valueAllocationPercent: 100, status: 'SCHEDULED', createdAt: stamp }],
    ['acceptanceDecisions', { id: k('acceptance'), workItemId: k('work'), decision: 'FULL', rationale: 'Constraint fixture only', conditions: [], status: 'ACTIVE', decidedBy: actorId, decidedAt: stamp }],
    ['completionCertificates', { id: k('certificate'), workItemId: k('work'), milestoneId: k('milestone'), certificateNumber: k('CERT'), acceptanceDecisionId: k('acceptance'), canonicalHash: 'a'.repeat(64), status: 'CERTIFIED', issuedBy: actorId, issuedAt: stamp }],
    ['paymentTriggerRules', { id: k('trigger'), milestoneId: k('milestone'), name: 'Fixture', ruleType: 'MILESTONE_COMPLETION', requiredAcceptanceCriterionIds: [], amountMinor: 100, currency: 'NGN', status: 'ACTIVE', createdAt: stamp }],
    ['paymentEligibilities', { id: k('eligibility'), milestoneId: k('milestone'), completionCertificateId: k('certificate'), paymentTriggerRuleId: k('trigger'), eligible: true, blockers: [], evaluatedBy: actorId, evaluatedAt: stamp }],
    ['financialEntitlements', { id: k('entitlement'), milestoneId: k('milestone'), paymentEligibilityId: k('eligibility'), currency: 'NGN', grossEarnedAmountMinor: 100, variationsAmountMinor: 0, retentionAmountMinor: 0, taxAmountMinor: 0, penaltyAmountMinor: 0, netPayableAmountMinor: 100, status: 'DRAFT', calculatedAt: stamp }],
    ['invoices', { id: k('invoice'), milestoneId: k('milestone'), financialEntitlementId: k('entitlement'), invoiceNumber: k('INV'), amountMinor: invoiceAmount, currency: 'NGN', status: 'SUBMITTED', submittedBy: actorId, createdAt: stamp }],
    ['fundingCommitments', { id: k('funding'), milestoneId: k('milestone'), providerKey: 'test-institution', externalCustodyReference: k('external-fixture'), committedAmountMinor: 300, currency: 'NGN', status: 'PENDING_CONFIRMATION', createdAt: stamp }],
    ...['a', 'b'].map(suffix => ['fundReservations', { id: k('reservation-' + suffix), fundingCommitmentId: k('funding'), invoiceId: k('invoice'), reservedAmountMinor: 100, status: 'RESERVED', createdAt: stamp }] as [string, Record<string, unknown>]),
  ];
  await scoped(async store => { for (const [collection, value] of rows) await store.append(collection, { ...value, workspaceId }); }, target);
  const release = (id: string, reservation: string, amount = 60) => ({ id: k(id), workspaceId, milestoneId: k('milestone'), financialEntitlementId: k('entitlement'), invoiceId: k('invoice'), fundReservationId: k('reservation-' + reservation), releaseType: 'PARTIAL', requestedAmountMinor: amount, currency: 'NGN', status: 'DRAFT', blockers: [], requestedBy: actorId, createdAt: stamp });
  const instruction = (id: string, amount = 60) => ({ id: k(id), workspaceId, releaseRequestId: k('release'), providerKey: 'test-institution', idempotencyKey: k(id), payloadDigest: k(id), beneficiaryReference: 'fixture-beneficiary', amountMinor: amount, currency: 'NGN', status: 'DRAFT', attempts: 0, createdAt: stamp });
  return { k, release, instruction };
}

async function transaction<T>(work: (sql: SqlClient, store: PostgresTrustStore) => Promise<T>) {
  return withTrustScope({ tenantId, workspaceId, actorId }, () => db.sql.begin(async sql => {
    await sql`SELECT set_config('app.tenant_id', ${tenantId}, true),set_config('app.workspace_id', ${workspaceId}, true)`;
    return work(sql, new PostgresTrustStore(sql, { withinTransaction: true }));
  }));
}

describe('FE05 financial claim caps in PostgreSQL', () => {
  it('serializes concurrent releases across different reservations on one entitlement', async () => {
    const f = await fixture('concurrent');
    const backends = new Set<number>(); let arrived = 0; let open!: () => void;
    const barrier = new Promise<void>(resolve => { open = resolve; });
    const outcomes = await Promise.allSettled(['a', 'b'].map(suffix => transaction(async (sql, store) => {
      const [row] = await sql<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`; backends.add(row.pid);
      if (++arrived === 2) open(); await barrier;
      await store.append('releaseRequests', f.release('release-' + suffix, suffix));
    })));
    expect(backends.size).toBe(2);
    expect(outcomes.filter(row => row.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter(row => row.status === 'rejected')).toHaveLength(1);
  });
  it('refuses multiple payment instructions exceeding a release and refuses cancellation while one is active', async () => {
    const f = await fixture('payment');
    await scoped(async store => { await store.append('releaseRequests', f.release('release', 'a')); await store.append('paymentInstructions', f.instruction('payment-1')); });
    await expect(scoped(store => store.append('paymentInstructions', f.instruction('payment-2')))).rejects.toThrow();
    await expect(scoped(store => store.replace('releaseRequests', { ...f.release('release', 'a'), status: 'CANCELLED' }))).rejects.toThrow();
  });
  it('permits partial staged releases within the entitlement cap', async () => {
    const f = await fixture('partial');
    await scoped(async store => { await store.append('releaseRequests', f.release('release-1', 'a', 60)); await store.append('releaseRequests', f.release('release-2', 'b', 40)); });
    await expect(scoped(store => store.append('releaseRequests', f.release('release-3', 'b', 1)))).rejects.toThrow();
  });
  it('refuses reducing an entitlement below already claimed amounts through direct SQL', async () => {
    const f = await fixture('reduce');
    await scoped(store => store.append('releaseRequests', f.release('release', 'a', 60)));
    await expect(transaction(async sql => { await sql`UPDATE financial_entitlements SET gross_earned_amount_minor=50,net_payable_amount_minor=50 WHERE id=${f.k('entitlement')}`; })).rejects.toThrow();
  });
  it('enforces caps for a nonowner runtime role with forced RLS', async () => {
    const f = await fixture('nonowner');
    const role = await db.provisionProbeRole!();
    await db.sql.unsafe(`GRANT SELECT,INSERT,UPDATE ON release_requests,payment_instructions,financial_entitlements,blueprint_milestones,fund_reservations,invoices TO "${role}"`);
    await expect(transaction(async (sql, store) => {
      await sql.unsafe(`SET LOCAL ROLE "${role}"`);
      const [profile] = await sql`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
      expect(profile).toMatchObject({ rolsuper: false, rolbypassrls: false });
      await store.append('releaseRequests', f.release('release-1', 'a', 60));
      await store.append('releaseRequests', f.release('release-2', 'b', 60));
    })).rejects.toThrow('RELEASES_EXCEED_ENTITLEMENT');
  });
  it('finds out-of-scope inconsistent history and rolls back the upgrade without permanent read policies', async () => {
    const historical = await createTestDatabaseInstance();
    const directory = await mkdtemp(path.join(tmpdir(), 'assurapay-fe-upgrade-'));
    try {
      const migrations = readMigrations(migrationsDirectory());
      for (const migration of migrations.slice(0, -1)) await copyFile(migration.path, path.join(directory, path.basename(migration.path)));
      await applyMigrations(historical.sql, directory);
      await scoped(store => store.append('trustWorkspaces', { id: workspaceId, tenantId, status: 'ACTIVE', version: 1 }), historical);
      const f = await fixture('history', historical);
      await scoped(async store => {
        await store.append('releaseRequests', f.release('release-1', 'a', 60));
        await store.append('releaseRequests', f.release('release-2', 'b', 60));
      }, historical);
      expect((await historical.sql`SELECT count(*)::int AS count FROM release_requests`)[0].count).toBe(0);
      await expect(applyMigrations(historical.sql, migrationsDirectory())).rejects.toThrow('FINANCIAL_CLAIM_HISTORY_REQUIRES_REVIEW');
      expect((await historical.sql`SELECT count(*)::int AS count FROM trust_migration_ledger`)[0].count).toBe(58);
      expect((await historical.sql`SELECT count(*)::int AS count FROM pg_policies WHERE policyname='financial_caps_migration_read'`)[0].count).toBe(0);
      expect(await scoped(store => store.list('releaseRequests'), historical)).toHaveLength(2);
    } finally {
      await historical.dispose();
      if (path.dirname(path.resolve(directory)) !== path.resolve(tmpdir()) || !path.basename(directory).startsWith('assurapay-fe-upgrade-')) throw new Error('TEST_DIRECTORY_OUTSIDE_TEMP_ROOT');
      await rm(directory, { recursive: true, force: true });
    }
  }, 120000);
  it('caps one invoice across separate reservations even when the entitlement has room', async () => {
    const f = await fixture('invoice-cap', db, 50);
    await scoped(store => store.append('releaseRequests', f.release('first', 'a', 40)));
    await expect(scoped(store => store.append('releaseRequests', f.release('second', 'b', 20)))).rejects.toThrow('RELEASES_EXCEED_INVOICE');
  });
  it('retains the server-selected provider reference scheme across durable reads and refuses changing it', async () => {
    const f = await fixture('reference-scheme');
    await scoped(async store => {
      await store.append('releaseRequests', f.release('release', 'a'));
      await store.append('paymentInstructions', { ...f.instruction('payment'), providerReferenceScheme: 'workspace-v1' });
      const instruction = (await store.list<{ id: string; providerReferenceScheme?: string }>('paymentInstructions')).find(row => row.id === f.k('payment'));
      expect(instruction?.providerReferenceScheme).toBe('workspace-v1');
    });
    await expect(transaction(async sql => { await sql`UPDATE payment_instructions SET provider_reference_scheme='legacy-v0',version=version+1 WHERE id=${f.k('payment')}`; })).rejects.toThrow('PAYMENT_REFERENCE_SCHEME_IMMUTABLE');
  });
});
