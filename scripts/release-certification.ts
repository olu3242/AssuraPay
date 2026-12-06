import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CERTIFICATION_STEPS } from '../packages/reos/src/stages/certify.ts';

type Report = {
  head: string;
  generatedAt: string;
  passed: boolean;
  steps: {
    id: string;
    passed: boolean;
    skipped: boolean;
    exitCode: number | null;
    outputTail?: string[];
  }[];
};
const metadata = [
  'docs/governance/reos/generated/',
  'docs/governance/execution-ledger/',
];

/** Bind all eleven gates to a clean source revision; metadata may record that revision afterward. */
export function verifyReleaseEvidence(
  report: Report,
  head: string,
  expectedHead: string,
  dirtyPaths: string[],
) {
  if (!/^[a-f0-9]{40}$/.test(head) || head !== expectedHead)
    throw new Error('RELEASE_HEAD_MISMATCH');
  if (report.head !== head) throw new Error('RELEASE_CERTIFICATION_STALE');
  if (
    !report.passed ||
    report.steps.length !== CERTIFICATION_STEPS.length ||
    CERTIFICATION_STEPS.some(
      ({ id }) =>
        report.steps.filter(
          (step) =>
            step.id === id &&
            step.passed &&
            !step.skipped &&
            (step.exitCode === 0 || step.exitCode === null),
        ).length !== 1,
    )
  )
    throw new Error('RELEASE_CERTIFICATION_INCOMPLETE');
  const sourceChanges = dirtyPaths.filter(
    (file) =>
      !metadata.some((prefix) => file.replaceAll('\\', '/').startsWith(prefix)),
  );
  if (sourceChanges.length) throw new Error('RELEASE_SOURCE_DIRTY');
  return {
    head,
    generatedAt: report.generatedAt,
    gateIds: report.steps.map((step) => step.id),
    sourceClean: true,
  };
}

function main() {
  const directory = path.resolve('artifacts/release-certification');
  mkdirSync(directory, { recursive: true });
  try {
    const bytes = readFileSync(
      'docs/governance/reos/generated/certification.json',
      'utf8',
    );
    const report = JSON.parse(bytes) as Report;
    const head = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
    const dirty = execFileSync(
      'git',
      ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
      { encoding: 'utf8' },
    )
      .split('\0')
      .filter(Boolean)
      .map((row) => row.slice(3));
    const verified = verifyReleaseEvidence(
      report,
      head,
      process.env.RELEASE_EXPECTED_SHA || head,
      dirty,
    );
    const evidence = {
      ...verified,
      passed: true,
      checkedAt: new Date().toISOString(),
      reportSha256: createHash('sha256').update(bytes).digest('hex'),
      node: process.version,
      platform: process.platform,
      workflowRun: process.env.GITHUB_RUN_ID
        ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
        : null,
      scope:
        'Repository certification only. Hosted identity, provider sandbox, and production readiness require separate evidence.',
    };
    writeFileSync(
      path.join(directory, 'provenance.json'),
      JSON.stringify(evidence, null, 2) + '\n',
    );
    console.log(
      `RELEASE_EVIDENCE_VERIFIED ${head} ${verified.gateIds.length} gates`,
    );
  } catch (error) {
    const code =
      error instanceof Error && /^RELEASE_[A-Z_]+$/.test(error.message)
        ? error.message
        : 'RELEASE_EVIDENCE_UNREADABLE';
    writeFileSync(
      path.join(directory, 'provenance.json'),
      JSON.stringify({ passed: false, code }, null, 2) + '\n',
    );
    throw new Error(code);
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main();
