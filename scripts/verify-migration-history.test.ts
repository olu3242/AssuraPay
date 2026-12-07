import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { readMigrations } from '@assurapay/database';
import { migrationPlan } from './run-migrations';
import { assessMigrationHistory, readGitMigrationHistory, REVIEWED_APPLIED_MIGRATION_PLAN, verifyMigrationHistory, type MigrationHistoryEntry } from './verify-migration-history';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(path.join(root, 'docs/operations/financial-migration-plan.json'), 'utf8'));
const approved = migrationPlan(path.join(root, 'supabase/migrations')).migrations;
const extra: MigrationHistoryEntry = { id: '20261208000000_guard_additive', ordinal: 60, checksum: createHash('sha256').update('SELECT 60;\n').digest('hex') };
const directories: string[] = [];

function fixture() {
  const directory = mkdtempSync(path.join(tmpdir(), 'assurapay-migration-history-'));
  directories.push(directory);
  const migrations = path.join(directory, 'supabase/migrations');
  mkdirSync(migrations, { recursive: true });
  mkdirSync(path.join(directory, 'docs/operations'), { recursive: true });
  mkdirSync(path.join(directory, 'empty-hooks'), { recursive: true });
  for (const migration of readMigrations(path.join(root, 'supabase/migrations')))
    copyFileSync(migration.path, path.join(migrations, path.basename(migration.path)));
  copyFileSync(path.join(root, 'docs/operations/financial-migration-plan.json'), path.join(directory, 'docs/operations/financial-migration-plan.json'));
  const git = (args: string[]) => execFileSync('git', args, { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(['init', '--quiet']);
  git(['config', 'user.name', 'Migration Guard Fixture']);
  git(['config', 'user.email', 'migration-guard@example.test']);
  git(['config', 'core.hooksPath', path.join(directory, 'empty-hooks')]);
  const commit = () => { git(['add', '--', 'supabase', 'docs']); git(['-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'record synthetic migration history']); return git(['rev-parse', 'HEAD']); };
  return { directory, migrations, git, commit };
}

afterAll(() => {
  const temporaryRoot = realpathSync(tmpdir());
  for (const directory of directories) {
    if (path.dirname(realpathSync(directory)) !== temporaryRoot || !path.basename(directory).startsWith('assurapay-migration-history-'))
      throw new Error('MIGRATION_HISTORY_FIXTURE_SCOPE_INVALID');
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('applied migration history remains immutable', () => {
  it('accepts all exact reviewed bytes and strictly append-only future SQL without applying it', () => {
    expect(manifest.planSha256).toBe(REVIEWED_APPLIED_MIGRATION_PLAN);
    expect(verifyMigrationHistory()).toMatchObject({ passed: true, code: 'MIGRATION_HISTORY_VERIFIED', reviewedAppliedMigrations: 59, packagedMigrations: 59 });
    expect(assessMigrationHistory([...approved, extra], manifest)).toMatchObject({ passed: true, additiveMigrationIds: [extra.id] });
  });

  it('reproduces the incident: a 58-file package must refuse an already-reviewed migration59', () => {
    const report = assessMigrationHistory(approved.slice(0, -1), manifest);
    expect(report).toMatchObject({ passed: false, code: 'APPLIED_FILE_MISSING' });
    expect(report.findings).toEqual([{ code: 'APPLIED_FILE_MISSING', migrationId: approved.at(-1)!.id }]);
  });

  it('distinguishes modified historical bytes from missing packaged files', () => {
    const changed = approved.map((entry, index) => index === 0 ? { ...entry, checksum: '0'.repeat(64) } : entry);
    const report = assessMigrationHistory(changed, manifest);
    expect(report).toMatchObject({ passed: false, code: 'APPLIED_MIGRATION_CHECKSUM_CHANGED' });
    expect(report.findings[0].migrationId).toBe(approved[0].id);
    expect(JSON.stringify(report)).not.toContain('SELECT');
  });

  it('refuses inserting new SQL before historical migrations even when historical bytes are unchanged', () => {
    const inserted = [approved[0], { ...extra, id: '202608019999_inserted_history' }, ...approved.slice(1)]
      .map((entry, index) => ({ ...entry, ordinal: index + 1 }));
    const report = assessMigrationHistory(inserted, manifest);
    expect(report.passed).toBe(false);
    expect(report.findings.some(entry => entry.code === 'HISTORICAL_MIGRATION_REORDERED')).toBe(true);
  });

  it('does not accept a regenerated manifest as authority to rewrite an applied file', () => {
    const changed = approved.map((entry, index) => index === 58 ? { ...entry, checksum: '1'.repeat(64) } : entry);
    const regenerated = { ...manifest, migrations: changed, planSha256: createHash('sha256').update(JSON.stringify(changed)).digest('hex') };
    expect(assessMigrationHistory(changed, regenerated)).toMatchObject({ passed: false, code: 'MIGRATION_HISTORY_APPROVAL_CHANGED' });
    expect(assessMigrationHistory(approved, { ...manifest, planSha256: '0'.repeat(64) })).toMatchObject({ passed: false, code: 'MIGRATION_HISTORY_MANIFEST_DIGEST_INVALID' });
  });

  it('rejects malformed and unavailable trusted Git references without treating missing evidence as a pass', () => {
    expect(verifyMigrationHistory({ requireBase: true })).toMatchObject({ passed: false, code: 'MIGRATION_HISTORY_BASE_REQUIRED' });
    expect(verifyMigrationHistory({ baseSha: 'main; private-input' })).toMatchObject({ passed: false, code: 'MIGRATION_HISTORY_BASE_REF_INVALID' });
    expect(verifyMigrationHistory({ baseSha: '0'.repeat(40) })).toMatchObject({ passed: false, code: 'MIGRATION_HISTORY_BASE_UNAVAILABLE' });
    expect(JSON.stringify(verifyMigrationHistory({ baseSha: 'main; private-input' }))).not.toContain('private-input');
  });

  it('reads exact Git bytes and rejects edits/deletion outside the reviewed prefix once present in the trusted base', () => {
    const test = fixture();
    const appended = path.join(test.migrations, extra.id + '.sql');
    writeFileSync(appended, 'SELECT 60;\n');
    const baseSha = test.commit();
    const base = readGitMigrationHistory(test.directory, baseSha);
    expect(base).toHaveLength(60);
    expect(base.at(-1)).toEqual(extra);
    base[0].checksum = '0'.repeat(64);
    expect(readGitMigrationHistory(test.directory, baseSha)[0]).toEqual(approved[0]);
    expect(verifyMigrationHistory({ repositoryRoot: test.directory, baseSha }).passed).toBe(true);

    writeFileSync(appended, 'SELECT 61;\n');
    expect(verifyMigrationHistory({ repositoryRoot: test.directory }).passed).toBe(true);
    expect(verifyMigrationHistory({ repositoryRoot: test.directory, baseSha })).toMatchObject({ passed: false, code: 'HISTORICAL_MIGRATION_MODIFIED' });

    unlinkSync(appended);
    expect(verifyMigrationHistory({ repositoryRoot: test.directory, baseSha })).toMatchObject({ passed: false, code: 'HISTORICAL_MIGRATION_DELETED' });
  });
});
