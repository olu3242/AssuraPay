import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function assessProductionAudit(report, exitCode) {
  const counts = report?.metadata?.vulnerabilities;
  const severities = ['info', 'low', 'moderate', 'high', 'critical'];
  if (report?.error || !counts || severities.some(key => !Number.isSafeInteger(counts[key]) || counts[key] < 0)) throw new Error('DEPENDENCY_AUDIT_UNAVAILABLE');
  if (exitCode !== 0 || severities.some(key => counts[key] !== 0)) throw new Error('DEPENDENCY_AUDIT_FINDINGS');
  return counts;
}

export function auditProductionDependencies() {
  if (!process.env.npm_execpath) throw new Error('DEPENDENCY_AUDIT_PACKAGE_MANAGER_REQUIRED');
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'audit', '--prod', '--audit-level=low', '--json'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 120_000 });
  let report;
  try { report = JSON.parse(result.stdout); } catch { throw new Error('DEPENDENCY_AUDIT_UNAVAILABLE'); }
  const counts = assessProductionAudit(report, result.status);
  mkdirSync('artifacts/release-certification', { recursive: true });
  writeFileSync('artifacts/release-certification/dependency-audit.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ gate: 'production-dependency-audit', passed: true, vulnerabilities: counts }));
  return counts;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { auditProductionDependencies(); }
  catch (error) {
    console.error(JSON.stringify({ error: /^DEPENDENCY_AUDIT_[A-Z_]+$/.test(error?.message ?? '') ? error.message : 'DEPENDENCY_AUDIT_UNAVAILABLE' }));
    process.exitCode = 1;
  }
}
