import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyMigrations,
  createPostgresPool,
  PostgresTrustStore,
  verifySchemaCompatibility,
  withTrustScope,
  type SqlClient,
} from '@assurapay/database';
import {
  sealBackup,
  openBackup,
  verifyRecoveryTargets,
} from './recovery-archive.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'artifacts/recovery-rehearsal');
const hash = (value: Buffer | string) =>
  createHash('sha256').update(value).digest('hex');
function docker(
  args: string[],
  input?: Buffer,
  env?: Record<string, string | undefined>,
): Buffer {
  const result = spawnSync('docker', args, {
    input,
    env: { ...process.env, ...env },
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.error || result.status !== 0)
    throw new Error('RECOVERY_DOCKER_COMMAND_FAILED');
  return result.stdout;
}
async function fingerprints(sql: SqlClient) {
  const tables = await sql<
    { tablename: string }[]
  >`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
  const records = [];
  for (const { tablename } of tables) {
    if (!/^[a-z_][a-z0-9_]*$/.test(tablename))
      throw new Error('RECOVERY_TABLE_IDENTIFIER_INVALID');
    const [row] = await sql.unsafe(
      `SELECT count(*)::int AS rows, encode(sha256(convert_to(coalesce(string_agg(document, '|' ORDER BY document),''),'UTF8')),'hex') AS fingerprint FROM (SELECT row_to_json(t)::text AS document FROM public."${tablename}" t) source`,
    );
    records.push({ table: tablename, ...row });
  }
  return records;
}
async function seed(sql: SqlClient, label: string) {
  const tenantId = `recovery-${label}`,
    workspaceId = `recovery-${label}-workspace`,
    actorId = `recovery-${label}-actor`;
  await withTrustScope({ tenantId, workspaceId, actorId }, async () => {
    const store = new PostgresTrustStore(sql);
    const stamp = new Date().toISOString();
    await store.append('trustWorkspaces', {
      id: workspaceId,
      tenantId,
      status: 'ACTIVE',
      version: 1,
      createdAt: stamp,
    });
    await store.append('agreements', {
      id: `${label}-contract`,
      workspaceId,
      contractNumber: `RECOVERY-${label}`,
      title: 'Isolated recovery rehearsal',
      contractType: 'PROCUREMENT',
      ownerUserId: actorId,
      status: 'DRAFT',
      version: 1,
      createdAt: stamp,
    });
    await store.audit({
      actorId,
      tenantId,
      workspaceId,
      eventType: 'RecoveryRehearsalSeeded',
      aggregateType: 'Agreement',
      aggregateId: `${label}-contract`,
      correlationId: randomUUID(),
      metadata: { synthetic: true },
    });
  });
}

/** Creates two new local databases; never connects to or resets a hosted application. */
export async function rehearseRecovery() {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const container = `assurapay-recovery-${suffix}`;
  const password = randomBytes(32).toString('hex');
  const key = randomBytes(32);
  const sourceName = `assurapay_recovery_source${suffix}`,
    targetName = `assurapay_recovery_target${suffix}`;
  let created = false;
  let admin: ReturnType<typeof createPostgresPool> | undefined,
    source: ReturnType<typeof createPostgresPool> | undefined,
    target: ReturnType<typeof createPostgresPool> | undefined;
  try {
    docker(
      [
        'run',
        '--detach',
        '--name',
        container,
        '--label',
        'assurapay.task=recovery-rehearsal',
        '--publish',
        '127.0.0.1::5432',
        '--env',
        'POSTGRES_PASSWORD',
        'postgres:17',
      ],
      undefined,
      { POSTGRES_PASSWORD: password },
    );
    created = true;
    const deadline = Date.now() + 60_000;
    while (true) {
      const probe = spawnSync('docker', [
        'exec',
        container,
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'postgres',
      ]);
      if (probe.status === 0) break;
      if (Date.now() >= deadline)
        throw new Error('RECOVERY_DATABASE_START_TIMEOUT');
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const inspection = JSON.parse(docker(['inspect', container]).toString());
    const binding = inspection[0].NetworkSettings.Ports['5432/tcp'][0];
    if (binding.HostIp !== '127.0.0.1')
      throw new Error('RECOVERY_LOOPBACK_BINDING_REQUIRED');
    const url = new URL(
      `postgres://postgres@127.0.0.1:${binding.HostPort}/postgres`,
    );
    url.password = password;
    admin = createPostgresPool({
      databaseUrl: url.href,
      ssl: 'disable',
      max: 1,
    });
    await admin.sql.unsafe(
      'CREATE ROLE assurapay_recovery_owner NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; CREATE ROLE assurapay_recovery_reader NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE',
    );
    await admin.sql.unsafe(
      `CREATE DATABASE "${sourceName}" OWNER assurapay_recovery_owner`,
    );
    await admin.sql.unsafe(`CREATE DATABASE "${targetName}"`);
    const sourceUrl = new URL(url),
      targetUrl = new URL(url);
    sourceUrl.pathname = '/' + sourceName;
    targetUrl.pathname = '/' + targetName;
    verifyRecoveryTargets(sourceUrl.href, targetUrl.href);
    source = createPostgresPool({
      databaseUrl: sourceUrl.href,
      ssl: 'disable',
      max: 1,
    });
    target = createPostgresPool({
      databaseUrl: targetUrl.href,
      ssl: 'disable',
      max: 1,
    });
    const migrations = path.join(root, 'supabase/migrations');
    await source.sql.unsafe('SET ROLE assurapay_recovery_owner');
    await applyMigrations(source.sql, migrations, {
      appliedBy: 'isolated-recovery-rehearsal',
    });
    await seed(source.sql, 'buyer');
    await seed(source.sql, 'seller');
    await source.sql.unsafe('RESET ROLE');
    const before = await fingerprints(source.sql);
    const backupStarted = Date.now();
    const plain = docker([
      'exec',
      container,
      'pg_dump',
      '-U',
      'postgres',
      '-d',
      sourceName,
      '--format=custom',
      '--no-owner',
      '--no-acl',
    ]);
    const archive = sealBackup(plain, key);
    const backupMs = Date.now() - backupStarted;
    const plaintextSha256 = hash(plain);
    plain.fill(0);
    const decrypted = openBackup(archive, key);
    if (hash(decrypted) !== plaintextSha256)
      throw new Error('RECOVERY_ARCHIVE_INTEGRITY_FAILED');
    const restoreStarted = Date.now();
    docker(
      [
        'exec',
        '-i',
        container,
        'pg_restore',
        '-U',
        'postgres',
        '-d',
        targetName,
        '--exit-on-error',
        '--single-transaction',
        '--no-owner',
        '--no-acl',
      ],
      decrypted,
    );
    decrypted.fill(0);
    // Restore data as the isolated backup operator, then separate schema and runtime authority.
    const relations = await target.sql<
      { name: string; kind: string }[]
    >`SELECT c.relname AS name,c.relkind AS kind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','S','v','m')`;
    for (const relation of relations) {
      if (!/^[a-z_][a-z0-9_]*$/.test(relation.name))
        throw new Error('RECOVERY_TABLE_IDENTIFIER_INVALID');
      const kind =
        relation.kind === 'S'
          ? 'SEQUENCE'
          : relation.kind === 'v'
            ? 'VIEW'
            : relation.kind === 'm'
              ? 'MATERIALIZED VIEW'
              : 'TABLE';
      await target.sql.unsafe(
        `ALTER ${kind} public."${relation.name}" OWNER TO assurapay_recovery_owner`,
      );
    }
    const functions = await target.sql<
      { signature: string }[]
    >`SELECT format('%I.%I(%s)',n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'`;
    for (const entry of functions)
      await target.sql.unsafe(
        `ALTER FUNCTION ${entry.signature} OWNER TO assurapay_recovery_owner`,
      );
    await admin.sql.unsafe(
      `ALTER DATABASE "${targetName}" OWNER TO assurapay_recovery_owner`,
    );
    const after = await fingerprints(target.sql);
    if (JSON.stringify(after) !== JSON.stringify(before))
      throw new Error('RECOVERY_RECORD_INTEGRITY_FAILED');
    const compatibility = await verifySchemaCompatibility(
      target.sql,
      migrations,
    );
    if (!compatibility.compatible)
      throw new Error('RECOVERY_SCHEMA_INCOMPATIBLE');
    await target.sql.unsafe('SET ROLE assurapay_recovery_owner');
    const replay = await applyMigrations(target.sql, migrations);
    await target.sql.unsafe('RESET ROLE');
    if (replay.some((row) => row.applied))
      throw new Error('RECOVERY_MIGRATION_REPLAY_CHANGED_HISTORY');
    const [rls] =
      await target.sql`SELECT count(*)::int AS unforced FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND (NOT relrowsecurity OR NOT relforcerowsecurity)`;
    if (rls.unforced !== 0) throw new Error('RECOVERY_RLS_NOT_PRESERVED');
    await target.sql.unsafe(
      'GRANT USAGE ON SCHEMA public TO assurapay_recovery_reader; GRANT SELECT ON agreements_v2 TO assurapay_recovery_reader',
    );
    const tenantIsolation = await target.sql.begin(async (sql) => {
      await sql.unsafe('SET LOCAL ROLE assurapay_recovery_reader');
      const [profile] =
        await sql`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
      const [unscoped] =
        await sql`SELECT count(*)::int AS rows FROM agreements_v2`;
      await sql`SELECT set_config('app.tenant_id','recovery-buyer',true),set_config('app.workspace_id','recovery-buyer-workspace',true)`;
      const scoped = await sql`SELECT id FROM agreements_v2`;
      return (
        !profile.rolsuper &&
        !profile.rolbypassrls &&
        unscoped.rows === 0 &&
        scoped.length === 1 &&
        scoped[0].id === 'buyer-contract'
      );
    });
    if (!tenantIsolation) throw new Error('RECOVERY_TENANT_ISOLATION_FAILED');
    const evidence = {
      generatedAt: new Date().toISOString(),
      gitSha: spawnSync('git', ['rev-parse', 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
      }).stdout.trim(),
      scope: 'ISOLATED_SYNTHETIC_POSTGRES_APPLICATION_RESTORE',
      hostedRestoreCertified: false,
      authServiceRestoreCertified: false,
      providerReconciliationCertified: false,
      sourceAndTargetDistinct: true,
      encryption: 'AES-256-GCM',
      encryptedSha256: hash(archive),
      plaintextSha256,
      backupMs,
      restoreMs: Date.now() - restoreStarted,
      applicationTables: before.length,
      migrationCount: replay.length,
      unchangedMigrationReplay: true,
      unforcedTables: rls.unforced,
      tenantIsolation,
      records: after,
      fingerprintsMatch: true,
      recoveryObjectives: 'MEASURED_LOCAL_REHEARSAL_ONLY_NO_HOSTED_RPO_RTO_SLA',
    };
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      path.join(directory, 'evidence.json'),
      JSON.stringify(evidence, null, 2),
    );
    console.log(
      JSON.stringify({
        passed: true,
        scope: evidence.scope,
        tables: before.length,
        migrations: replay.length,
        restoreMs: evidence.restoreMs,
        fingerprintsMatch: true,
      }),
    );
    return evidence;
  } finally {
    key.fill(0);
    await Promise.allSettled([
      admin?.dispose(),
      source?.dispose(),
      target?.dispose(),
    ]);
    if (created) {
      const labels = JSON.parse(
        docker([
          'inspect',
          '--format',
          '{{json .Config.Labels}}',
          container,
        ]).toString(),
      );
      if (
        labels['assurapay.task'] !== 'recovery-rehearsal' ||
        !/^assurapay-recovery-[a-f0-9]{12}$/.test(container)
      )
        throw new Error('RECOVERY_CONTAINER_OWNERSHIP_INVALID');
      docker(['rm', '--force', '--volumes', container]);
    }
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  rehearseRecovery().catch((error) => {
    console.error(
      JSON.stringify({
        error: 'RECOVERY_REHEARSAL_FAILED',
        code: /^[A-Z][A-Z0-9_]+$/.test(error?.code ?? '')
          ? error.code
          : /^RECOVERY_[A-Z0-9_]+$/.test(error?.message ?? '')
            ? error.message
            : undefined,
        migrationId: error?.migrationId,
      }),
    );
    process.exitCode = 1;
  });
