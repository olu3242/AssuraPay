import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigrations, createPostgresPool, readMigrations, verifySchemaCompatibility } from '@assurapay/database';
import { prepareReviewedManagementMigration, type ManagementLedgerRow } from './reviewed-management-migration';
import { migrationPlan } from './run-migrations';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'artifacts/local-verification');
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function docker(args: string[], environment?: Record<string, string>) {
  const result = spawnSync('docker', args, { env: { ...process.env, ...environment }, maxBuffer: 8 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error('MANAGEMENT_REHEARSAL_DOCKER_FAILED');
  return result.stdout.toString();
}
function assert(value: unknown, code: string): asserts value {
  if (!value) throw new Error(code);
}

/** Owns a new loopback-only cluster; never uses an inherited database URL or hosted records. */
export async function rehearseReviewedManagementMigration() {
  mkdirSync(output, { recursive: true });
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const container = 'assurapay-management-' + suffix;
  const database = 'assurapay_management_' + suffix;
  const password = randomBytes(32).toString('hex');
  const baselineDirectory = mkdtempSync(path.join(output, 'management-baseline-'));
  const migrations = path.join(root, 'supabase/migrations');
  const files = readMigrations(migrations);
  const plan = migrationPlan(migrations);
  assert(files.length === 59, 'MANAGEMENT_REHEARSAL_REVIEWED_SET_REQUIRED');
  for (const file of files.slice(0, -1)) copyFileSync(file.path, path.join(baselineDirectory, path.basename(file.path)));
  let created = false;
  let admin: ReturnType<typeof createPostgresPool> | undefined;
  let target: ReturnType<typeof createPostgresPool> | undefined;
  try {
    docker(['run', '--detach', '--name', container, '--label', 'assurapay.task=management-migration-rehearsal',
      '--publish', '127.0.0.1::5432', '--env', 'POSTGRES_PASSWORD', 'postgres:17'], { POSTGRES_PASSWORD: password });
    created = true;
    const deadline = Date.now() + 60_000;
    while (true) {
      const result = spawnSync('docker', ['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']);
      if (result.status === 0) break;
      if (Date.now() >= deadline) throw new Error('MANAGEMENT_REHEARSAL_START_TIMEOUT');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    const binding = JSON.parse(docker(['inspect', container]))[0].NetworkSettings.Ports['5432/tcp'][0];
    assert(binding.HostIp === '127.0.0.1', 'MANAGEMENT_REHEARSAL_LOOPBACK_REQUIRED');
    const url = new URL('postgres://postgres@127.0.0.1:' + binding.HostPort + '/postgres');
    url.password = password;
    admin = createPostgresPool({ databaseUrl: url.href, ssl: 'disable', max: 1 });
    await admin.sql.unsafe('CREATE ROLE assurapay_schema_owner NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE');
    await admin.sql.unsafe(`CREATE DATABASE "${database}" OWNER assurapay_schema_owner`);
    url.pathname = '/' + database;
    target = createPostgresPool({ databaseUrl: url.href, ssl: 'disable', max: 1 });
    await target.sql.unsafe('SET ROLE assurapay_schema_owner');
    await applyMigrations(target.sql, baselineDirectory, { appliedBy: 'isolated-management-baseline' });
    const [owner] = await target.sql`SELECT current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user`;
    assert(owner.current_user === 'assurapay_schema_owner' && !owner.rolsuper && !owner.rolbypassrls && !owner.rolcreatedb && !owner.rolcreaterole,
      'MANAGEMENT_REHEARSAL_OWNER_PRIVILEGES_INVALID');
    await target.sql.unsafe('RESET ROLE');
    const before = await target.sql`SELECT * FROM public.trust_migration_ledger ORDER BY ordinal`;
    const ledger = before.map(row => ({ migration_id: String(row.migration_id), checksum: String(row.checksum), ordinal: Number(row.ordinal) }));
    const prepared = await prepareReviewedManagementMigration({ projectRef: plan.projectRef, approvedPlan: plan.planSha256, ledger });
    assert(prepared.pendingMigrationIds.length === 1 && prepared.pendingMigrationIds[0] === files.at(-1)!.id,
      'MANAGEMENT_REHEARSAL_PENDING_SET_INVALID');

    // A concurrent writer changes history after preparation. The transaction must refuse
    // BEFORE adding the new column, and preserve that intervening committed state.
    await target.sql`UPDATE trust_migration_ledger SET checksum=${'0'.repeat(64)} WHERE migration_id=${ledger[0].migration_id}`;
    const intervening = await target.sql`SELECT * FROM public.trust_migration_ledger ORDER BY ordinal`;
    let staleRefused = false;
    try { await target.sql.unsafe(prepared.sql); }
    catch (error) { staleRefused = error instanceof Error && error.message.includes('MIGRATION_LEDGER_CHANGED_REVIEW_REQUIRED'); }
    finally { await target.sql.unsafe('ROLLBACK'); }
    assert(staleRefused, 'MANAGEMENT_REHEARSAL_STALE_SNAPSHOT_ACCEPTED');
    const afterRefusal = await target.sql`SELECT * FROM public.trust_migration_ledger ORDER BY ordinal`;
    const absent = await target.sql`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='payment_instructions' AND column_name='provider_reference_scheme'`;
    assert(hash(afterRefusal) === hash(intervening) && absent.length === 0,
      'MANAGEMENT_REHEARSAL_REFUSAL_CHANGED_SCHEMA_OR_HISTORY');
    await target.sql`UPDATE trust_migration_ledger SET checksum=${ledger[0].checksum} WHERE migration_id=${ledger[0].migration_id}`;
    assert(hash(await target.sql`SELECT * FROM public.trust_migration_ledger ORDER BY ordinal`) === hash(before),
      'MANAGEMENT_REHEARSAL_BASELINE_NOT_RESTORED');

    await target.sql.unsafe(prepared.sql);
    const after = await target.sql`SELECT * FROM public.trust_migration_ledger ORDER BY ordinal`;
    assert(after.length === 59 && hash(after.slice(0, 58)) === hash(before),
      'MANAGEMENT_REHEARSAL_UPGRADE_CHANGED_HISTORY');
    const compatibility = await verifySchemaCompatibility(target.sql, migrations);
    assert(compatibility.compatible, 'MANAGEMENT_REHEARSAL_SCHEMA_INCOMPATIBLE');
    const full: ManagementLedgerRow[] = after.map(row => ({ migration_id: String(row.migration_id), checksum: String(row.checksum), ordinal: Number(row.ordinal) }));
    const replay = await prepareReviewedManagementMigration({ projectRef: plan.projectRef, approvedPlan: plan.planSha256, ledger: full });
    assert(replay.pendingMigrationIds.length === 0, 'MANAGEMENT_REHEARSAL_REPLAY_HAS_PENDING_DDL');
    await target.sql.unsafe(replay.sql);
    assert(hash(await target.sql`SELECT * FROM public.trust_migration_ledger ORDER BY ordinal`) === hash(after),
      'MANAGEMENT_REHEARSAL_REPLAY_CHANGED_HISTORY');
    const [catalog] = await target.sql`SELECT count(*)::int AS tables, count(*) FILTER(WHERE NOT c.relrowsecurity OR NOT c.relforcerowsecurity)::int AS unforced FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`;
    assert(catalog.tables === 117 && catalog.unforced === 0, 'MANAGEMENT_REHEARSAL_RLS_NOT_PRESERVED');
    const [ownerAfter] = await target.sql`SELECT rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='assurapay_schema_owner'`;
    assert(Object.values(ownerAfter).every(value => value === false), 'MANAGEMENT_REHEARSAL_ROLE_CHANGED');
    const evidence = {
      checkedAt: new Date().toISOString(),
      gitSha: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim(),
      passed: true,
      scope: 'ISOLATED_POSTGRES_17_MANAGEMENT_TRANSACTION_REHEARSAL',
      hostedApplied: false,
      usesHostedCredentials: false,
      projectRef: plan.projectRef,
      planSha256: plan.planSha256,
      preparedSqlSha256: prepared.sqlSha256,
      baselineMigrations: before.length,
      finalMigrations: after.length,
      original58Unchanged: true,
      restrictedSchemaOwner: true,
      staleSnapshotRefusedBeforeDdl: true,
      rollbackPreservedConcurrentState: true,
      compatible: compatibility.compatible,
      idempotentReplay: true,
      applicationTables: catalog.tables,
      unforcedTables: catalog.unforced,
      baselineLedgerSha256: hash(before),
      finalLedgerSha256: hash(after),
      localTransport: 'LOOPBACK_ONLY_DISPOSABLE_DATABASE_NO_HOSTED_TLS_CLAIM',
    };
    writeFileSync(path.join(output, 'ah-management-migration-rehearsal.json'), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify(evidence));
    return evidence;
  } finally {
    await Promise.allSettled([admin?.dispose(), target?.dispose()]);
    if (created) {
      const labels = JSON.parse(docker(['inspect', '--format', '{{json .Config.Labels}}', container]));
      assert(labels['assurapay.task'] === 'management-migration-rehearsal' && /^assurapay-management-[a-f0-9]{12}$/.test(container),
        'MANAGEMENT_REHEARSAL_CONTAINER_OWNERSHIP_INVALID');
      docker(['rm', '--force', '--volumes', container]);
    }
    assert(path.dirname(realpathSync(baselineDirectory)) === realpathSync(output) && path.basename(baselineDirectory).startsWith('management-baseline-'),
      'MANAGEMENT_REHEARSAL_DIRECTORY_OWNERSHIP_INVALID');
    rmSync(baselineDirectory, { recursive: true, force: true });
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  rehearseReviewedManagementMigration().catch(error => {
    console.error(JSON.stringify({ error: 'MANAGEMENT_REHEARSAL_FAILED', code: /^MANAGEMENT_[A-Z0-9_]+$/.test(error?.message ?? '') ? error.message : undefined }));
    process.exitCode = 1;
  });
