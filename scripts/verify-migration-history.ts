import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVED_SUPABASE_PROJECT } from '@assurapay/shared';
import { migrationPlan } from './run-migrations';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Owner-reviewed applied-history approval. A new approval must be reviewed explicitly. */
export const REVIEWED_APPLIED_MIGRATION_PLAN = '039c26791e60cee24299569cea7ac771aa275efe87f6bfaa85caac4197cc758d';
export type MigrationHistoryEntry = { id: string; ordinal: number; checksum: string };
export type AppliedMigrationManifest = { projectRef: string; planSha256: string; migrations: MigrationHistoryEntry[] };
export type MigrationHistoryFinding = { code: string; migrationId?: string };
export type MigrationHistoryReport = {
  passed: boolean;
  code: string;
  checkedAt: string;
  packagedMigrations: number;
  reviewedAppliedMigrations: number;
  reviewedPlanSha256?: string;
  projectRef?: string;
  additiveMigrationIds: string[];
  findings: MigrationHistoryFinding[];
  trustedBaseSha?: string;
  trustedBaseMigrations?: number;
};

class MigrationHistoryError extends Error {
  constructor(readonly code: string) { super(code); this.name = 'MigrationHistoryError'; }
}

// Git commits are content-addressed; reuse their byte snapshot within this process.
// Current working files are always reread, and callers receive independent copies.
const immutableGitSnapshots = new Map<string, readonly MigrationHistoryEntry[]>();

function validEntries(value: unknown): value is MigrationHistoryEntry[] {
  if (!Array.isArray(value) || !value.length) return false;
  return value.every((entry: unknown, index) => {
    if (!entry || typeof entry !== 'object') return false;
    const row = entry as Partial<MigrationHistoryEntry>;
    return typeof row.id === 'string' && /^[0-9]{12,14}_[a-z0-9_]+$/.test(row.id) &&
      row.ordinal === index + 1 && typeof row.checksum === 'string' && /^[a-f0-9]{64}$/.test(row.checksum) &&
      (index === 0 || (value[index - 1] as MigrationHistoryEntry).id < row.id);
  });
}

function reviewedManifest(value: unknown): AppliedMigrationManifest {
  if (!value || typeof value !== 'object') throw new MigrationHistoryError('MIGRATION_HISTORY_MANIFEST_INVALID');
  const manifest = value as Partial<AppliedMigrationManifest>;
  if (manifest.projectRef !== APPROVED_SUPABASE_PROJECT.projectRef || !validEntries(manifest.migrations) ||
    typeof manifest.planSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.planSha256))
    throw new MigrationHistoryError('MIGRATION_HISTORY_MANIFEST_INVALID');
  const entries = manifest.migrations.map(({ id, ordinal, checksum }) => ({ id, ordinal, checksum }));
  const calculated = createHash('sha256').update(JSON.stringify(entries)).digest('hex');
  if (calculated !== manifest.planSha256) throw new MigrationHistoryError('MIGRATION_HISTORY_MANIFEST_DIGEST_INVALID');
  if (calculated !== REVIEWED_APPLIED_MIGRATION_PLAN) throw new MigrationHistoryError('MIGRATION_HISTORY_APPROVAL_CHANGED');
  return { projectRef: manifest.projectRef, planSha256: calculated, migrations: entries };
}

function comparePrefix(
  packaged: readonly MigrationHistoryEntry[],
  protectedEntries: readonly MigrationHistoryEntry[],
  source: 'APPLIED' | 'BASE',
): MigrationHistoryFinding[] {
  const byId = new Map(packaged.map(entry => [entry.id, entry]));
  const findings: MigrationHistoryFinding[] = [];
  for (const entry of protectedEntries) {
    const current = byId.get(entry.id);
    if (!current) findings.push({ code: source === 'APPLIED' ? 'APPLIED_FILE_MISSING' : 'HISTORICAL_MIGRATION_DELETED', migrationId: entry.id });
    else if (current.checksum !== entry.checksum) findings.push({ code: source === 'APPLIED' ? 'APPLIED_MIGRATION_CHECKSUM_CHANGED' : 'HISTORICAL_MIGRATION_MODIFIED', migrationId: entry.id });
    else if (packaged[entry.ordinal - 1]?.id !== entry.id) findings.push({ code: 'HISTORICAL_MIGRATION_REORDERED', migrationId: entry.id });
  }
  return findings;
}

/** Compare exact canonical byte hashes and order. This function executes no SQL. */
export function assessMigrationHistory(
  packaged: readonly MigrationHistoryEntry[],
  manifestValue: unknown,
  trustedBase?: { sha: string; migrations: readonly MigrationHistoryEntry[] },
): MigrationHistoryReport {
  const report: MigrationHistoryReport = { passed: false, code: 'MIGRATION_HISTORY_INVALID', checkedAt: new Date().toISOString(),
    packagedMigrations: packaged.length, reviewedAppliedMigrations: 0, additiveMigrationIds: [], findings: [] };
  try {
    if (!validEntries(packaged)) throw new MigrationHistoryError('MIGRATION_HISTORY_PACKAGED_SET_INVALID');
    const manifest = reviewedManifest(manifestValue);
    report.reviewedAppliedMigrations = manifest.migrations.length;
    report.reviewedPlanSha256 = manifest.planSha256;
    report.projectRef = manifest.projectRef;
    report.findings.push(...comparePrefix(packaged, manifest.migrations, 'APPLIED'));
    if (trustedBase) {
      if (!/^[a-f0-9]{40}$/.test(trustedBase.sha) || !validEntries(trustedBase.migrations))
        throw new MigrationHistoryError('MIGRATION_HISTORY_BASE_INVALID');
      report.trustedBaseSha = trustedBase.sha;
      report.trustedBaseMigrations = trustedBase.migrations.length;
      report.findings.push(...comparePrefix(packaged, trustedBase.migrations, 'BASE'));
    }
    if (report.findings.length) return { ...report, code: report.findings[0].code };
    report.additiveMigrationIds = packaged.slice(manifest.migrations.length).map(entry => entry.id);
    return { ...report, passed: true, code: 'MIGRATION_HISTORY_VERIFIED' };
  } catch (error) {
    const code = error instanceof MigrationHistoryError ? error.code : 'MIGRATION_HISTORY_INVALID';
    return { ...report, code, findings: [...report.findings, { code }] };
  }
}

/** Read the trusted base using argument-vector Git calls, never shell interpolation. */
export function readGitMigrationHistory(repositoryRoot: string, baseSha: string): MigrationHistoryEntry[] {
  if (!/^[a-f0-9]{40}$/.test(baseSha)) throw new MigrationHistoryError('MIGRATION_HISTORY_BASE_REF_INVALID');
  const git = (args: string[]) => execFileSync('git', args, { cwd: repositoryRoot, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    git(['cat-file', '-e', `${baseSha}^{commit}`]);
    const cacheKey = path.resolve(repositoryRoot) + '\0' + baseSha;
    const recorded = immutableGitSnapshots.get(cacheKey);
    if (recorded) return recorded.map(entry => ({ ...entry }));
    const entries = git(['ls-tree', '-r', '-z', '--full-tree', baseSha, '--', 'supabase/migrations']).toString('utf8').split('\0').filter(Boolean);
    const files = entries.filter(entry => /\tsupabase\/migrations\/[^/]+\.sql$/.test(entry)).map(entry => {
      const match = entry.match(/^([0-9]{6}) blob [a-f0-9]+\t(supabase\/migrations\/([0-9]{12,14}_[a-z0-9_]+)\.sql)$/);
      if (!match || !['100644', '100755'].includes(match[1])) throw new MigrationHistoryError('MIGRATION_HISTORY_BASE_TREE_INVALID');
      return { id: match[3], checksum: createHash('sha256').update(git(['show', `${baseSha}:${match[2]}`])).digest('hex') };
    }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    if (!files.length) throw new MigrationHistoryError('MIGRATION_HISTORY_BASE_EMPTY');
    const snapshot = files.map((file, index) => Object.freeze({ ...file, ordinal: index + 1 }));
    immutableGitSnapshots.set(cacheKey, Object.freeze(snapshot));
    return snapshot.map(entry => ({ ...entry }));
  } catch (error) {
    if (error instanceof MigrationHistoryError) throw error;
    throw new MigrationHistoryError('MIGRATION_HISTORY_BASE_UNAVAILABLE');
  }
}

export function verifyMigrationHistory(options: { repositoryRoot?: string; directory?: string; manifestPath?: string; baseSha?: string; requireBase?: boolean } = {}): MigrationHistoryReport {
  const repositoryRoot = options.repositoryRoot ?? root;
  try {
    if (options.requireBase && !options.baseSha) throw new MigrationHistoryError('MIGRATION_HISTORY_BASE_REQUIRED');
    const packaged = migrationPlan(options.directory ?? path.join(repositoryRoot, 'supabase/migrations')).migrations;
    let manifest: unknown;
    try { manifest = JSON.parse(readFileSync(options.manifestPath ?? path.join(repositoryRoot, 'docs/operations/financial-migration-plan.json'), 'utf8')); }
    catch { throw new MigrationHistoryError('MIGRATION_HISTORY_MANIFEST_UNAVAILABLE'); }
    const trustedBase = options.baseSha === undefined ? undefined : { sha: options.baseSha, migrations: readGitMigrationHistory(repositoryRoot, options.baseSha) };
    return assessMigrationHistory(packaged, manifest, trustedBase);
  } catch (error) {
    const code = error instanceof MigrationHistoryError ? error.code : 'MIGRATION_HISTORY_READ_FAILED';
    return { passed: false, code, checkedAt: new Date().toISOString(), packagedMigrations: 0, reviewedAppliedMigrations: 0, additiveMigrationIds: [], findings: [{ code }] };
  }
}

function main() {
  const baseSha = process.env.MIGRATION_GUARD_BASE_SHA;
  const requireBase = process.env.MIGRATION_GUARD_REQUIRE_BASE === 'true';
  const report = verifyMigrationHistory({ baseSha, requireBase });
  const directory = path.join(root, 'artifacts/release-certification');
  mkdirSync(directory, { recursive: true });
  const filename = baseSha !== undefined || requireBase ? 'migration-history-ci.json' : 'migration-history.json';
  writeFileSync(path.join(directory, filename), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
  if (!report.passed) process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch { console.error(JSON.stringify({ passed: false, code: 'MIGRATION_HISTORY_REPORT_FAILED' })); process.exitCode = 1; }
}
