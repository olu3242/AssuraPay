import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyMigrations,
  createPostgresPool,
  readMigrations,
  verifySchemaCompatibility,
} from '@assurapay/database';
import {
  APPROVED_SUPABASE_PROJECT,
  validateSupabaseProject,
} from '@assurapay/shared';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function migrationPlan(
  directory = path.join(root, 'supabase/migrations'),
) {
  const files = readMigrations(directory);
  if (files.some((file) => file.sql.includes('\r\n')))
    throw new Error('MIGRATION_NONCANONICAL_LINE_ENDINGS');
  const migrations = files.map(({ id, ordinal, checksum }) => ({
    id,
    ordinal,
    checksum,
  }));
  const planSha256 = createHash('sha256')
    .update(JSON.stringify(migrations))
    .digest('hex');
  return {
    projectRef: APPROVED_SUPABASE_PROJECT.projectRef,
    planSha256,
    migrations,
  };
}

export function migrationExecutionConfig(
  args: string[],
  env: Record<string, string | undefined>,
) {
  const plan = migrationPlan();
  const apply = args.includes('--apply');
  if (args.includes('--plan') || (!apply && !args.includes('--check')))
    return { action: 'plan' as const, plan };
  const project = args
    .find((value) => value.startsWith('--project-ref='))
    ?.slice('--project-ref='.length);
  if (project !== plan.projectRef)
    throw new Error('MIGRATION_APPROVED_PROJECT_REQUIRED');
  const databaseUrl = env.ASSURAPAY_MIGRATION_DATABASE_URL;
  if (!databaseUrl) throw new Error('MIGRATION_ADMIN_CONNECTION_REQUIRED');
  validateSupabaseProject(
    {
      ...env,
      SUPABASE_PROJECT_REF: project,
      SUPABASE_URL: APPROVED_SUPABASE_PROJECT.url,
    },
    databaseUrl,
  );
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(
    new URL(databaseUrl).hostname,
  );
  if (new URL(databaseUrl).port === '6543')
    throw new Error('MIGRATION_SESSION_CONNECTION_REQUIRED');
  const migrationRole = env.ASSURAPAY_MIGRATION_ROLE?.trim();
  if (migrationRole && migrationRole !== 'assurapay_schema_owner')
    throw new Error('MIGRATION_ROLE_NOT_AUTHORIZED');
  const ssl = env.ASSURAPAY_DATABASE_SSL;
  if (ssl !== 'verify-full' && !(local && ssl === 'disable'))
    throw new Error('MIGRATION_VERIFIED_TLS_REQUIRED');
  if (apply && !args.includes('--approved-plan=' + plan.planSha256))
    throw new Error('MIGRATION_REVIEWED_PLAN_REQUIRED');
  return {
    action: apply ? ('apply' as const) : ('check' as const),
    plan,
    databaseUrl,
    migrationRole,
    ssl: ssl as 'disable' | 'verify-full',
  };
}

export async function runMigrations(
  args: string[],
  env: Record<string, string | undefined>,
) {
  const config = migrationExecutionConfig(args, env);
  if (config.action === 'plan') return config.plan;
  const pool = createPostgresPool({
    databaseUrl: config.databaseUrl,
    ssl: config.ssl,
    sslCaCertificate: env.ASSURAPAY_DATABASE_CA_CERT?.replace(/\\n/g, '\n'),
    max: 1,
    applicationName: 'assurapay-controlled-migration',
    statementTimeoutSeconds: 300,
  });
  try {
    if (config.migrationRole)
      await pool.sql`SELECT set_config('role', ${config.migrationRole}, false)`;
    const directory = path.join(root, 'supabase/migrations');
    const outcomes =
      config.action === 'apply'
        ? await applyMigrations(pool.sql, directory, {
            appliedBy: 'assurapay-reviewed-plan:' + config.plan.planSha256,
          })
        : undefined;
    const compatibility = await verifySchemaCompatibility(pool.sql, directory);
    return {
      projectRef: config.plan.projectRef,
      planSha256: config.plan.planSha256,
      action: config.action,
      outcomes,
      compatibility,
    };
  } finally {
    await pool.dispose();
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runMigrations(process.argv.slice(2), process.env)
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      if ('compatibility' in result && !result.compatibility.compatible)
        process.exitCode = 1;
    })
    .catch((error) => {
      const code =
        typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]+$/.test(error.code)
          ? error.code
          : /^MIGRATION_[A-Z0-9_]+$/.test(error?.message)
            ? error.message
            : 'MIGRATION_EXECUTION_FAILED';
      console.error(JSON.stringify({ error: code }));
      process.exitCode = 1;
    });
}
