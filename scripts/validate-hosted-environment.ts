import { X509Certificate } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPostgresPool, verifySchemaCompatibility, type SchemaCompatibility } from '@assurapay/database';
import { loadAssertionKeyring, loadGatewayConfig } from '@assurapay/identity';
import { isDurableDeployment, loadPersistenceConfig, type PersistenceRuntimeConfig } from '@assurapay/runtime';
import { APPROVED_SUPABASE_PROJECT, loadSupabaseAuthenticationConfig, validateSupabaseProject } from '@assurapay/shared';
import uatEnvironment from '../config/uat-environment.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
type Environment = Record<string, string | undefined>;
export type HostedEnvironmentProbes = {
  transport?: typeof fetch;
  schema?: (config: PersistenceRuntimeConfig, directory: string) => Promise<SchemaCompatibility>;
};
export type HostedEnvironmentReport = {
  ready: boolean;
  code: string;
  profile: 'HOSTED_PREDEPLOYMENT' | 'LOCAL_BUILD';
  checkedAt: string;
  projectRef?: string;
  gitSha?: string;
  checks: { configuration: boolean; authentication: boolean; schema: boolean };
  schema?: { pending: number; pendingRequired: number; divergent: number; missingTables: number };
};

class HostedEnvironmentError extends Error {
  constructor(readonly code: string) { super(code); this.name = 'HostedEnvironmentError'; }
}

function safeFailureCode(error: unknown): string {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  return typeof code === 'string' && /^(?:AUTH_CONFIG_|SUPABASE_|ASSERTION_|GATEWAY_|PERSISTENCE_CONFIG_|HOSTED_)[A-Z0-9_]{1,80}$/.test(code)
    ? code : 'HOSTED_ENVIRONMENT_VALIDATION_FAILED';
}

/** Returned credentials stay in this process; only the report below may be serialized. */
function configuration(env: Environment) {
  const authentication = loadSupabaseAuthenticationConfig(env);
  if (!env.SUPABASE_PROJECT_REF?.trim()) throw new HostedEnvironmentError('HOSTED_PROJECT_REF_REQUIRED');
  if (!env.DATABASE_URL?.trim() || !env.ASSURAPAY_HOSTED_DATABASE_URL?.trim()) throw new HostedEnvironmentError('HOSTED_DATABASE_ALIASES_REQUIRED');
  validateSupabaseProject(env);
  loadAssertionKeyring(env);
  const gateway = loadGatewayConfig({ ...env, NODE_ENV: 'production' });
  if (!gateway.requireDistributedReplayProtection) throw new HostedEnvironmentError('HOSTED_DISTRIBUTED_REPLAY_REQUIRED');
  const persistence = loadPersistenceConfig(env);
  if (!isDurableDeployment(persistence.deployment) || persistence.adapter !== 'postgres' || !persistence.databaseUrl)
    throw new HostedEnvironmentError('HOSTED_DURABLE_POSTGRES_REQUIRED');
  if (!persistence.verifyMigrations || !persistence.verifySchema) throw new HostedEnvironmentError('HOSTED_SCHEMA_VERIFICATION_REQUIRED');
  if (persistence.ssl !== 'verify-full') throw new HostedEnvironmentError('HOSTED_VERIFIED_TLS_REQUIRED');
  if (!persistence.sslCaCertificate) throw new HostedEnvironmentError('HOSTED_DATABASE_CA_REQUIRED');
  try { if (!new X509Certificate(persistence.sslCaCertificate).ca) throw new Error(); }
  catch { throw new HostedEnvironmentError('HOSTED_DATABASE_CA_INVALID'); }
  if (env.LIVE_PAYMENTS_ENABLED?.trim().toLowerCase() !== 'false' || env.PAYMENT_MODE?.trim().toLowerCase() !== 'sandbox')
    throw new HostedEnvironmentError('HOSTED_SANDBOX_REQUIRED');
  let application: URL;
  try { application = new URL(env.APP_BASE_URL?.trim() ?? ''); }
  catch { throw new HostedEnvironmentError('HOSTED_APP_BASE_URL_REQUIRED'); }
  if (application.protocol !== 'https:' || application.username || application.password || application.search || application.hash || application.pathname !== '/')
    throw new HostedEnvironmentError('HOSTED_APP_BASE_URL_INVALID');
  if (env.VERCEL_GIT_COMMIT_REF === uatEnvironment.branch && application.origin !== uatEnvironment.stableUrl)
    throw new HostedEnvironmentError('HOSTED_UAT_APP_URL_MISMATCH');
  if (env.ASSURAPAY_APP_URL?.trim()) {
    try { if (new URL(env.ASSURAPAY_APP_URL.trim()).href !== application.href) throw new Error(); }
    catch { throw new HostedEnvironmentError('HOSTED_APP_URL_ALIAS_MISMATCH'); }
  }
  return { authentication, persistence };
}

async function schemaProbe(config: PersistenceRuntimeConfig, directory: string): Promise<SchemaCompatibility> {
  const pool = createPostgresPool({ databaseUrl: config.databaseUrl!, ssl: 'verify-full', sslCaCertificate: config.sslCaCertificate,
    max: 1, connectTimeoutSeconds: 10, statementTimeoutSeconds: 15, applicationName: 'assurapay-predeploy-readonly' });
  try { return await pool.sql.begin(async transaction => {
    await transaction`SET TRANSACTION READ ONLY`;
    return await verifySchemaCompatibility(transaction, directory);
  }); }
  finally { await pool.dispose(); }
}

/** Read-only deployment gate. It never creates users, migrates schema or invokes financial/email providers. */
export async function validateHostedEnvironment(env: Environment, args: string[] = [], probes: HostedEnvironmentProbes = {}): Promise<HostedEnvironmentReport> {
  const hosted = Boolean(env.VERCEL_ENV) || args.includes('--hosted');
  const report: HostedEnvironmentReport = { ready: false, code: 'HOSTED_ENVIRONMENT_VALIDATION_FAILED', profile: hosted ? 'HOSTED_PREDEPLOYMENT' : 'LOCAL_BUILD',
    checkedAt: new Date().toISOString(), checks: { configuration: false, authentication: false, schema: false } };
  if (!hosted) return { ...report, ready: true, code: 'LOCAL_BUILD_PROFILE' };
  report.projectRef = APPROVED_SUPABASE_PROJECT.projectRef;
  if (/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA ?? '')) report.gitSha = env.VERCEL_GIT_COMMIT_SHA;
  try {
    const { authentication, persistence } = configuration(env);
    report.checks.configuration = true;
    let response: Response;
    try { response = await (probes.transport ?? fetch)(authentication.url + '/auth/v1/settings', {
      headers: { apikey: authentication.key }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000) }); }
    catch { throw new HostedEnvironmentError('HOSTED_AUTH_UNAVAILABLE'); }
    if (response.status === 401 || response.status === 403) throw new HostedEnvironmentError('HOSTED_AUTH_KEY_REJECTED');
    if (response.status !== 200) throw new HostedEnvironmentError('HOSTED_AUTH_UNAVAILABLE');
    let settings: unknown;
    try { settings = await response.json(); }
    catch { throw new HostedEnvironmentError('HOSTED_AUTH_SETTINGS_INVALID'); }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new HostedEnvironmentError('HOSTED_AUTH_SETTINGS_INVALID');
    const auth = settings as { external?: { email?: unknown }; disable_signup?: unknown; mailer_autoconfirm?: unknown };
    if (auth.external?.email !== true || auth.disable_signup !== false) throw new HostedEnvironmentError('HOSTED_EMAIL_AUTH_REQUIRED');
    if (auth.mailer_autoconfirm !== false) throw new HostedEnvironmentError('HOSTED_EMAIL_CONFIRMATION_REQUIRED');
    report.checks.authentication = true;
    let schema: SchemaCompatibility;
    try { schema = await (probes.schema ?? schemaProbe)(persistence, path.join(root, 'supabase/migrations')); }
    catch { throw new HostedEnvironmentError('HOSTED_DATABASE_UNAVAILABLE'); }
    report.schema = { pending: schema.pending.length, pendingRequired: schema.pendingRequired.length, divergent: schema.divergent.length, missingTables: schema.missingTables.length };
    if (schema.pending.length || schema.pendingRequired.length) throw new HostedEnvironmentError('HOSTED_MIGRATIONS_PENDING');
    if (!schema.compatible || schema.divergent.length || schema.missingTables.length) throw new HostedEnvironmentError('HOSTED_SCHEMA_INCOMPATIBLE');
    report.checks.schema = true;
    return { ...report, ready: true, code: 'HOSTED_ENVIRONMENT_READY' };
  } catch (error) { return { ...report, code: safeFailureCode(error) }; }
}

async function main() {
  const report = await validateHostedEnvironment(process.env, process.argv.slice(2));
  const directory = path.join(root, 'artifacts/release-certification');
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'environment-contract.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
  if (!report.ready) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main().catch(() => { console.error(JSON.stringify({ ready: false, code: 'HOSTED_ENVIRONMENT_REPORT_FAILED' })); process.exitCode = 1; });
}
