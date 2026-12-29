import { describe, expect, it } from 'vitest';
import { readMigrations } from '@assurapay/database';
import { migrationPlan } from './run-migrations';
import { prepareReviewedManagementMigration } from './reviewed-management-migration';
import path from 'node:path';

const directory = path.resolve('supabase/migrations');
const plan = migrationPlan(directory);
const ledger = plan.migrations.slice(0, -1).map(migration => ({
  migration_id: migration.id, checksum: migration.checksum, ordinal: migration.ordinal,
}));
const input = { projectRef: plan.projectRef, approvedPlan: plan.planSha256, ledger, directory };

describe('reviewed management transport prepares the canonical migration transaction', () => {
  it('records only pending original SQL and canonical ledger writes, with a locked server snapshot guard', async () => {
    const prepared = await prepareReviewedManagementMigration(input);
    const last = readMigrations(directory).at(-1)!;
    expect(prepared.status).toBe('PREPARED_NOT_APPLIED');
    expect(prepared.pendingMigrationIds).toEqual([last.id]);
    expect(prepared.sql).toContain(last.sql);
    expect(prepared.sql.indexOf('pg_advisory_xact_lock')).toBeLessThan(prepared.sql.indexOf('MIGRATION_LEDGER_CHANGED_REVIEW_REQUIRED'));
    expect(prepared.sql.indexOf('MIGRATION_LEDGER_CHANGED_REVIEW_REQUIRED')).toBeLessThan(prepared.sql.indexOf(last.sql));
    expect(prepared.sql).toContain('SET LOCAL ROLE assurapay_schema_owner;');
    expect(prepared.sql).toContain('rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole');
    expect(prepared.sql).toContain('assurapay-reviewed-plan:' + plan.planSha256);
    expect(prepared.sql).toContain("current_setting('assurapay.management_migration_started_at')");
    expect(prepared.sql.endsWith('COMMIT;')).toBe(true);
    expect(prepared).not.toHaveProperty('outcomes');
    expect(prepared).not.toHaveProperty('applied');
  });
  it('rejects wrong project, unapproved bytes and changed or noncontiguous ledger history before SQL preparation', async () => {
    await expect(prepareReviewedManagementMigration({ ...input, projectRef: 'aaaaaaaaaaaaaaaaaaaa' })).rejects.toThrow('MIGRATION_APPROVED_PROJECT_REQUIRED');
    await expect(prepareReviewedManagementMigration({ ...input, approvedPlan: '0'.repeat(64) })).rejects.toThrow('MIGRATION_REVIEWED_PLAN_REQUIRED');
    await expect(prepareReviewedManagementMigration({ ...input, ledger: [{ ...ledger[0], checksum: '0'.repeat(64) }, ...ledger.slice(1)] })).rejects.toThrow('MIGRATION_LEDGER_PREFIX_MISMATCH');
    await expect(prepareReviewedManagementMigration({ ...input, ledger: ledger.slice(1) })).rejects.toThrow('MIGRATION_LEDGER_PREFIX_MISMATCH');
    await expect(prepareReviewedManagementMigration({ ...input, ledger: [] })).rejects.toThrow('MIGRATION_EXISTING_LEDGER_REQUIRED');
  });
  it('prepares no DDL when a freshly read ledger already records the full reviewed set', async () => {
    const full = plan.migrations.map(migration => ({ migration_id: migration.id, checksum: migration.checksum, ordinal: migration.ordinal }));
    const prepared = await prepareReviewedManagementMigration({ ...input, ledger: full });
    expect(prepared.pendingMigrationIds).toEqual([]);
    expect(prepared.sql).not.toContain('ALTER TABLE payment_instructions ADD COLUMN provider_reference_scheme');
    expect(prepared.sql).not.toContain('INSERT INTO trust_migration_ledger');
    expect(prepared.sql).toContain('MIGRATION_LEDGER_CHANGED_REVIEW_REQUIRED');
  });
});
