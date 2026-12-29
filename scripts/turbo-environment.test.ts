import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const turboPackage = require.resolve('turbo/package.json');
const turboBinary = path.join(path.dirname(turboPackage), 'bin/turbo');
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const configuration = JSON.parse(readFileSync(path.join(root, 'turbo.json'), 'utf8'));
const fixtures: string[] = [];
const synthetic = {
  SUPABASE_URL: 'https://fixture.example.test', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_A', SUPABASE_PROJECT_REF: 'synthetic-project',
  VITE_SUPABASE_URL: 'https://fixture.example.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_A', VITE_SUPABASE_PROJECT_ID: 'synthetic-project',
  DATABASE_URL: 'postgres://fixture:synthetic@fixture.invalid/app', ASSURAPAY_HOSTED_DATABASE_URL: 'postgres://fixture:synthetic@fixture.invalid/app',
  ASSURAPAY_DATABASE_URL: 'postgres://fixture:synthetic@fixture.invalid/app', ASSURAPAY_DEPLOYMENT: 'persistent-preview', ASSURAPAY_PERSISTENCE_ADAPTER: 'postgres',
  ASSURAPAY_VERIFY_MIGRATIONS: 'true', ASSURAPAY_VERIFY_SCHEMA: 'true',
  ASSURAPAY_DATABASE_SSL: 'verify-full', ASSURAPAY_DATABASE_CA_CERT: 'synthetic-ca-input',
  IDENTITY_ASSERTION_KEYS: 'synthetic-keyring-input', IDENTITY_ASSERTION_ACTIVE_KEY_ID: 'synthetic-active',
  IDENTITY_ASSERTION_ISSUER: 'synthetic-issuer', IDENTITY_ASSERTION_AUDIENCE: 'synthetic-audience',
  APP_BASE_URL: 'https://fixture.example.test', ASSURAPAY_APP_URL: 'https://fixture.example.test',
  NODE_ENV: 'production', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'fixture-branch', VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40),
  PAYMENT_MODE: 'sandbox', LIVE_PAYMENTS_ENABLED: 'false', PAYMENT_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: 'sk_test_synthetic', EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_synthetic',
};

function fixture() {
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(), 'assurapay-turbo-env-')));
  fixtures.push(directory);
  mkdirSync(path.join(directory, 'apps/web'), { recursive: true });
  writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name: 'assurapay-turbo-environment-fixture', private: true, packageManager: manifest.packageManager, workspaces: ['apps/*'] }));
  writeFileSync(path.join(directory, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
  writeFileSync(path.join(directory, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  apps/web: {}\n");
  writeFileSync(path.join(directory, 'turbo.json'), JSON.stringify(configuration));
  writeFileSync(path.join(directory, 'apps/web/package.json'), JSON.stringify({ name: '@assurapay/web', version: '0.0.0', private: true, scripts: { build: 'node probe.cjs' } }));
  writeFileSync(path.join(directory, 'apps/web/probe.cjs'), `
const fs = require('node:fs');
const expected = ${JSON.stringify(synthetic)};
const valuesReachedChild = Object.entries(expected).every(([name,value]) => process.env[name] === value);
const undeclaredPrivateBlocked = process.env.ASSURAPAY_UNDECLARED_PRIVATE_VALUE === undefined && process.env.ASSURAPAY_MIGRATION_DATABASE_URL === undefined && process.env.SUPABASE_SERVICE_ROLE_KEY === undefined;
const output = '.next/strict-environment-probe.json';
const runs = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output,'utf8')).runs : 0;
fs.mkdirSync('.next',{recursive:true});
fs.writeFileSync(output,JSON.stringify({valuesReachedChild,undeclaredPrivateBlocked,runs:runs+1}));
if (!valuesReachedChild || !undeclaredPrivateBlocked) process.exitCode = 1;
`);
  return directory;
}

function controlledEnvironment(change: Record<string, string> = {}): NodeJS.ProcessEnv {
  const operatingSystem: Record<string, string | undefined> = {};
  for (const name of ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'WINDIR', 'COMSPEC', 'ComSpec', 'TEMP', 'TMP', 'HOME', 'USERPROFILE'])
    if (process.env[name]) operatingSystem[name] = process.env[name];
  return { ...operatingSystem, ...synthetic, CI: 'true', TURBO_TELEMETRY_DISABLED: '1',
    ASSURAPAY_UNDECLARED_PRIVATE_VALUE: 'synthetic-private-A', ASSURAPAY_MIGRATION_DATABASE_URL: 'synthetic-operator-only', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-privileged-key', ...change, NODE_ENV: 'production' };
}

function run(directory: string, extra: string[] = [], change: Record<string, string> = {}) {
  const command = manifest.scripts.build.split(/\s+/);
  if (command.shift() !== 'turbo') throw new Error('PINNED_TURBO_BUILD_REQUIRED');
  const result = spawnSync(process.execPath, [turboBinary, ...command, ...extra], { cwd: directory, env: controlledEnvironment(change), encoding: 'utf8', timeout: 45_000, maxBuffer: 4 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error('TURBO_ENVIRONMENT_FIXTURE_FAILED');
  return result.stdout;
}

afterAll(() => {
  for (const directory of fixtures) {
    const resolved = realpathSync(directory);
    if (resolved.toLowerCase() !== path.resolve(directory).toLowerCase() || path.dirname(resolved).toLowerCase() !== realpathSync(tmpdir()).toLowerCase() || !path.basename(resolved).startsWith('assurapay-turbo-env-'))
      throw new Error('TURBO_FIXTURE_CLEANUP_SCOPE_INVALID');
    rmSync(resolved, { recursive: true, force: true });
  }
});

describe('pinned Turbo strict build environment', () => {
  it('pins the deployed runner and keeps operator credentials outside its build contract', () => {
    expect(manifest.devDependencies.turbo).toBe('2.11.10');
    expect(JSON.parse(readFileSync(turboPackage, 'utf8')).version).toBe('2.11.10');
    expect(manifest.scripts.build).toBe('turbo run build --filter={apps/web}...');
    expect(configuration.envMode).toBe('strict');
    expect(configuration.tasks.build.env.length).toBe(new Set(configuration.tasks.build.env).size);
    expect(configuration.tasks.build.env).not.toContain('ASSURAPAY_MIGRATION_DATABASE_URL');
    expect(configuration.tasks.build.env).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(configuration.tasks.build.env.some((name: string) => name.includes('*'))).toBe(false);
  });

  it('delivers declared values under strict mode, blocks private values, reruns the gate and hashes configuration changes', () => {
    const directory = fixture();
    run(directory);
    const output = path.join(directory, 'apps/web/.next/strict-environment-probe.json');
    expect(JSON.parse(readFileSync(output, 'utf8'))).toEqual({ valuesReachedChild: true, undeclaredPrivateBlocked: true, runs: 1 });
    run(directory);
    expect(JSON.parse(readFileSync(output, 'utf8'))).toEqual({ valuesReachedChild: true, undeclaredPrivateBlocked: true, runs: 2 });
    const dryRun = (change: Record<string, string> = {}) => {
      const report = JSON.parse(run(directory, ['--dry=json'], change));
      return report.tasks.find((task: { taskId: string }) => task.taskId === '@assurapay/web#build');
    };
    const original = dryRun();
    const changed = dryRun({ SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_B' });
    const privateChanged = dryRun({ ASSURAPAY_UNDECLARED_PRIVATE_VALUE: 'synthetic-private-B' });
    expect(original.hash).toMatch(/^[a-f0-9]+$/);
    expect(changed.hash).not.toBe(original.hash);
    expect(privateChanged.hash).toBe(original.hash);
    expect(original.resolvedTaskDefinition.cache).toBe(false);
    const report = { runner: 'turbo', version: '2.11.10', strictMode: true, declaredValuesReachedChild: true, undeclaredPrivateValuesBlocked: true,
      repeatedBuildsExecuted: 2, buildCacheDisabled: true, originalHash: original.hash, declaredChangeHash: changed.hash, privateChangeHash: privateChanged.hash };
    const evidence = path.join(root, 'artifacts/release-certification');
    mkdirSync(evidence, { recursive: true });
    writeFileSync(path.join(evidence, 'turbo-environment.json'), JSON.stringify(report, null, 2) + '\n');
    console.info(JSON.stringify(report));
  }, 120_000);
});
