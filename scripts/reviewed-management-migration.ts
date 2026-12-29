import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigrations, type SqlClient, type SqlParameter } from '@assurapay/database';
import { APPROVED_SUPABASE_PROJECT } from '@assurapay/shared';
import { migrationPlan } from './run-migrations';

export type ManagementLedgerRow = {
  migration_id: string;
  checksum: string;
  ordinal: number;
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const normalized = (text: string) => text.replace(/\s+/g, ' ').trim();
function literal(value: SqlParameter): string {
  if (typeof value === 'string' && !value.includes('\0'))
    return "'" + value.replaceAll("'", "''") + "'";
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  throw new Error('MIGRATION_RECORDING_PARAMETER_UNSUPPORTED');
}

/**
 * Prepare an existing database upgrade through the canonical runner, without connecting.
 *
 * The management API submits one SQL transaction rather than maintaining a callback's
 * database session. This adapter records the SAME applyMigrations callback against a
 * checked ledger snapshot. Its server-side recheck, after the canonical advisory lock,
 * refuses a snapshot changed since review. It never reports an offline recording as an
 * applied migration. A caller must separately certify transport, backup and execution.
 */
export async function prepareReviewedManagementMigration(input: {
  projectRef: string;
  approvedPlan: string;
  ledger: readonly ManagementLedgerRow[];
  directory?: string;
}) {
  const directory = input.directory ?? path.join(root, 'supabase/migrations');
  const plan = migrationPlan(directory);
  if (input.projectRef !== APPROVED_SUPABASE_PROJECT.projectRef)
    throw new Error('MIGRATION_APPROVED_PROJECT_REQUIRED');
  if (input.approvedPlan !== plan.planSha256)
    throw new Error('MIGRATION_REVIEWED_PLAN_REQUIRED');
  const ledger = [...input.ledger].sort((a, b) => a.ordinal - b.ordinal);
  if (!ledger.length || ledger.length > plan.migrations.length)
    throw new Error('MIGRATION_EXISTING_LEDGER_REQUIRED');
  for (const [index, row] of ledger.entries()) {
    const expected = plan.migrations[index];
    if (row.migration_id !== expected.id || row.ordinal !== expected.ordinal || row.checksum !== expected.checksum)
      throw new Error('MIGRATION_LEDGER_PREFIX_MISMATCH');
  }

  const statements: string[] = [];
  let inTransaction = false;
  let ledgerRead = false;
  let lockRecorded = false;
  const client = (async (template: TemplateStringsArray, ...parameters: SqlParameter[]) => {
    if (!inTransaction) throw new Error('MIGRATION_TRANSACTION_REQUIRED');
    const shape = normalized(template.join('?'));
    if (shape === 'SELECT migration_id, checksum FROM trust_migration_ledger') {
      if (ledgerRead || !lockRecorded) throw new Error('MIGRATION_RECORDING_ORDER_INVALID');
      ledgerRead = true;
      return ledger.map(({ migration_id, checksum }) => ({ migration_id, checksum }));
    }
    if (shape === 'SELECT pg_advisory_xact_lock(?)') {
      if (lockRecorded || parameters.length !== 1) throw new Error('MIGRATION_RECORDING_ORDER_INVALID');
      lockRecorded = true;
    } else if (!shape.startsWith('CREATE TABLE IF NOT EXISTS trust_migration_ledger (') &&
      !shape.startsWith('INSERT INTO trust_migration_ledger (migration_id, checksum, applied_by, execution_ms, ordinal) VALUES (')) {
      // A changed canonical runner needs a new adapter review, not permissive SQL replay.
      throw new Error('MIGRATION_CANONICAL_QUERY_CHANGED');
    }
    const isInsert = shape.startsWith('INSERT INTO trust_migration_ledger');
    const rendered = template.reduce((sql, part, index) => {
      if (index >= parameters.length) return sql + part;
      const value = isInsert && index === 3
        ? "greatest(0, ceil(extract(epoch FROM (clock_timestamp() - current_setting('assurapay.management_migration_started_at')::timestamptz)) * 1000))::integer"
        : literal(parameters[index]);
      return sql + part + value;
    }, '');
    statements.push(rendered.trim() + ';');
    return [];
  }) as SqlClient;
  client.begin = async operation => {
    if (inTransaction) throw new Error('MIGRATION_NESTED_TRANSACTION_REFUSED');
    inTransaction = true;
    try { return await operation(client); }
    finally { inTransaction = false; }
  };
  client.unsafe = async text => {
    if (!inTransaction || !ledgerRead) throw new Error('MIGRATION_RECORDING_ORDER_INVALID');
    statements.push("SELECT set_config('assurapay.management_migration_started_at', clock_timestamp()::text, true);");
    statements.push(text);
    return [] as never;
  };
  client.json = () => { throw new Error('MIGRATION_RECORDING_PARAMETER_UNSUPPORTED'); };
  const prepared = await applyMigrations(client, directory, {
    appliedBy: 'assurapay-reviewed-plan:' + plan.planSha256,
  });
  if (!lockRecorded || !ledgerRead || statements.length < 2)
    throw new Error('MIGRATION_CANONICAL_TRANSACTION_INCOMPLETE');
  const snapshot = literal(JSON.stringify(ledger));
  const guard = `DO $assurapay_ledger_guard$
DECLARE actual jsonb;
BEGIN
  IF current_user <> 'assurapay_schema_owner' OR EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole)
  ) THEN RAISE EXCEPTION 'MIGRATION_RESTRICTED_SCHEMA_OWNER_REQUIRED'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('migration_id', migration_id, 'checksum', checksum, 'ordinal', ordinal)
    ORDER BY ordinal, migration_id), '[]'::jsonb) INTO actual FROM public.trust_migration_ledger;
  IF actual IS DISTINCT FROM ${snapshot}::jsonb THEN
    RAISE EXCEPTION 'MIGRATION_LEDGER_CHANGED_REVIEW_REQUIRED';
  END IF;
END $assurapay_ledger_guard$;`;
  // The first recorded statement is the canonical transaction-scoped advisory lock.
  const sql = [
    '-- PREPARED ONLY: requires separately reviewed management transport and backup evidence.',
    '-- Approved project: ' + input.projectRef,
    '-- Approved plan: ' + plan.planSha256,
    'BEGIN;',
    'SET LOCAL standard_conforming_strings = on;',
    "SET LOCAL statement_timeout = '300s';",
    "SET LOCAL lock_timeout = '30s';",
    'SET LOCAL ROLE assurapay_schema_owner;',
    'SET LOCAL search_path = public, pg_temp;',
    statements[0],
    guard,
    ...statements.slice(1),
    'COMMIT;',
  ].join('\n');
  return {
    status: 'PREPARED_NOT_APPLIED' as const,
    projectRef: input.projectRef,
    planSha256: plan.planSha256,
    expectedLedgerCount: ledger.length,
    pendingMigrationIds: prepared.filter(outcome => outcome.applied).map(outcome => outcome.id),
    sqlSha256: createHash('sha256').update(sql).digest('hex'),
    sql,
  };
}
