import { describe, expect, it } from 'vitest';
import {
  evaluateSampleDeliveryProof,
  sampleDeliveryProof,
  SAMPLE_DELIVERY_POLICY,
  SAMPLE_SCENARIOS,
} from './delivery-proof-preview';
import { sampleWorkflowGuidance } from './sample-workflow-guidance';

const matching = evaluateSampleDeliveryProof(
  SAMPLE_DELIVERY_POLICY,
  sampleDeliveryProof('matching'),
);
const initial = {
  terms: true,
  evidence: true,
  evaluation: matching,
  reviewed: [false, false, false],
  accepted: false,
  authorized: false,
  settled: false,
};
describe('advisory lifecycle preview', () => {
  it('prioritizes unmet terms and missing evidence over even inconsistent downstream flags', () => {
    expect(
      sampleWorkflowGuidance({
        ...initial,
        terms: false,
        accepted: true,
        authorized: true,
        settled: true,
      }).stage,
    ).toBe('terms');
    expect(
      sampleWorkflowGuidance({
        ...initial,
        evidence: false,
        accepted: true,
        authorized: true,
        settled: true,
      }).stage,
    ).toBe('evidence');
  });
  for (const [scenario] of SAMPLE_SCENARIOS.filter(
    ([name]) => name !== 'matching',
  ))
    it(`explains the ${scenario} blocker without assigning approval authority`, () => {
      const evaluation = evaluateSampleDeliveryProof(
        SAMPLE_DELIVERY_POLICY,
        sampleDeliveryProof(scenario),
      );
      const result = sampleWorkflowGuidance({
        ...initial,
        evaluation,
        accepted: true,
        authorized: true,
        settled: true,
      });
      expect(result.stage).toBe('exceptions');
      expect(result.owner).toBe('Sellers');
      expect(result.blockers).toEqual(
        evaluation.checks
          .filter((c) => c.status === 'FAIL')
          .map((c) => c.label),
      );
    });
  it('advises independent steps without changing state', () => {
    expect(sampleWorkflowGuidance(initial)).toMatchObject({
      stage: 'review',
      owner: 'Buyers',
    });
    expect(
      sampleWorkflowGuidance({ ...initial, reviewed: [true, true, true] })
        .stage,
    ).toBe('review');
    expect(sampleWorkflowGuidance({ ...initial, accepted: true }).owner).toBe(
      'Finance Teams',
    );
    expect(
      sampleWorkflowGuidance({ ...initial, accepted: true, authorized: true })
        .stage,
    ).toBe('settle');
    expect(
      sampleWorkflowGuidance({
        ...initial,
        accepted: true,
        authorized: true,
        settled: true,
      }).stage,
    ).toBe('complete');
    expect(initial.accepted).toBe(false);
    expect(initial.authorized).toBe(false);
  });
});
