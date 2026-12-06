import { describe, expect, it } from 'vitest';
import { verifyReleaseEvidence } from './release-certification';
import { CERTIFICATION_STEPS } from '../packages/reos/src/stages/certify';
const head = 'a'.repeat(40);
const report = () => ({
  head,
  generatedAt: '2026-12-05T00:00:00Z',
  passed: true,
  steps: CERTIFICATION_STEPS.map(({ id }) => ({
    id,
    passed: true,
    skipped: false,
    exitCode: 0,
  })),
});
describe('release provenance refuses unsupported certification claims', () => {
  it('binds every gate to the actual clean revision', () => {
    expect(
      verifyReleaseEvidence(report(), head, head, []).gateIds,
    ).toHaveLength(11);
  });
  it('rejects stale evidence even when it reports green', () => {
    expect(() =>
      verifyReleaseEvidence(
        { ...report(), head: 'b'.repeat(40) },
        head,
        head,
        [],
      ),
    ).toThrow('RELEASE_CERTIFICATION_STALE');
  });
  it('rejects a checkout that differs from the requested PR head', () => {
    expect(() =>
      verifyReleaseEvidence(report(), head, 'b'.repeat(40), []),
    ).toThrow('RELEASE_HEAD_MISMATCH');
  });
  it('rejects skipped, failed, missing and duplicate gates', () => {
    for (const steps of [
      report().steps.slice(1),
      report().steps.map((step, i) => (i ? step : { ...step, skipped: true })),
      report().steps.map((step, i) => (i ? step : { ...step, passed: false })),
      [...report().steps.slice(1), report().steps[1]],
    ]) {
      expect(() =>
        verifyReleaseEvidence({ ...report(), steps }, head, head, []),
      ).toThrow('RELEASE_CERTIFICATION_INCOMPLETE');
    }
  });
  it('refuses changed or untracked source while accepting generated evidence', () => {
    for (const file of [
      'apps/web/app/page.tsx',
      'scripts/new.ts',
      'docs/product/RELEASE.md',
    ])
      expect(() => verifyReleaseEvidence(report(), head, head, [file])).toThrow(
        'RELEASE_SOURCE_DIRTY',
      );
    expect(
      verifyReleaseEvidence(report(), head, head, [
        'docs/governance/reos/generated/certification.json',
        'docs/governance/execution-ledger/new-entry.json',
      ]).sourceClean,
    ).toBe(true);
  });
});
