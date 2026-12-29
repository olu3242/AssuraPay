import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, PostgresTrustStore } from '@assurapay/database';
import { auditIntegrityHash } from '@assurapay/shared';
import type { AuditRecord } from '@assurapay/shared';
import { createTestDatabaseInstance, migrationsDirectory, type TestDatabase } from './index';

describe('append-only audit writer privileges', () => {
  let db: TestDatabase;
  let role: string;
  beforeAll(async () => {
    db = await createTestDatabaseInstance();
    await applyMigrations(db.sql, migrationsDirectory());
    role = await db.provisionProbeRole!();
    if (!/^probe_db_[a-z0-9]+$/.test(role)) throw new Error('AUDIT_PROBE_ROLE_INVALID');
  }, 120_000);
  afterAll(async () => { await db?.dispose(); }, 120_000);
  it('serializes concurrent audit chains without table mutation or maintenance privileges', async () => {
      const [privileges] = await db.sql<{ update: boolean; delete: boolean; truncate: boolean }[]>`
        SELECT has_table_privilege(${role},'trust_audit_records','UPDATE') AS update,
          has_table_privilege(${role},'trust_audit_records','DELETE') AS delete,
          has_table_privilege(${role},'trust_audit_records','TRUNCATE') AS truncate`;
      expect(privileges).toEqual({ update: false, delete: false, truncate: false });
      await Promise.all(Array.from({ length: 8 }, (_, index) => db.sql.begin(async tx => {
        await tx.unsafe(`SET LOCAL ROLE "${role}"`);
        await new PostgresTrustStore(tx, { withinTransaction: true }).audit({
          actorId: 'anonymous', eventType: 'AuthenticationFailed', aggregateType: 'UserIdentity',
          aggregateId: 'unknown', correlationId: 'audit-role-' + index, metadata: { index },
        });
      })));
      const positions = await db.sql<{ position: number }[]>`SELECT chain_position::int AS position FROM trust_audit_records ORDER BY chain_position`;
      expect(positions.map(row => row.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      const records = await new PostgresTrustStore(db.sql).list<AuditRecord>('auditRecords');
      expect(records).toHaveLength(8);
      for (let index = 0; index < records.length; index++) {
        expect(records[index].previousHash).toBe(index ? records[index - 1].integrityHash : undefined);
        expect(records[index].integrityHash).toBe(auditIntegrityHash(records[index], value => createHash('sha256').update(value).digest('hex')));
      }
  });
});
