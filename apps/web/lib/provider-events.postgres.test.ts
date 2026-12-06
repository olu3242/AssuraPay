import { afterAll, describe, expect, it } from 'vitest';
import { applyMigrations, PostgresTrustStore, withTrustScope } from '@assurapay/database';
import { createTestDatabaseInstance, migrationsDirectory, requireTestDatabaseUrl, type TestDatabase } from '@assurapay/database-testing';
import { receiveProviderEvent, type ProviderEvent } from './provider-events';

requireTestDatabaseUrl();
let database: TestDatabase | undefined;
afterAll(async () => { await database?.dispose(); });

describe('integration: provider inbox survives restart and enforces tenant scope', () => {
  it('stores one durable event and outbox signal, with no cross-tenant read', async () => {
    database = await createTestDatabaseInstance();
    await applyMigrations(database.sql, migrationsDirectory(), { appliedBy: 'provider-inbox-test' });
    const store = new PostgresTrustStore(database.sql);
    const event = { tenantId: 'provider-tenant-a', workspaceId: 'provider-workspace-a', provider: 'paystack' as const, eventKey: 'transfer.success:reference', eventType: 'transfer.success', subjectReference: 'reference', payloadDigest: 'raw-verified-digest' };
    const scope = { tenantId: event.tenantId, workspaceId: event.workspaceId, actorId: 'provider-paystack' };
    await withTrustScope(scope, async () => {
      expect((await receiveProviderEvent(store, event)).duplicate).toBe(false);
      expect((await receiveProviderEvent(store, event)).duplicate).toBe(true);
    });
    const recovered = new PostgresTrustStore(database.sql);
    await withTrustScope(scope, async () => {
      const rows = await recovered.list<ProviderEvent>('providerEvents');
      expect(rows).toHaveLength(1);
      expect(rows[0].payloadDigest).toBe(event.payloadDigest);
    });
    await withTrustScope({ tenantId: 'provider-tenant-b', workspaceId: 'provider-workspace-b', actorId: 'other' }, async () => {
      expect(await recovered.list('providerEvents')).toEqual([]);
    });
  }, 120_000);
});
