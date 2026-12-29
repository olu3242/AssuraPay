import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  distanceMetres,
  evaluateSampleDeliveryProof,
  sampleDeliveryProof,
  SAMPLE_DELIVERY_POLICY,
  SAMPLE_SCENARIOS,
} from './delivery-proof-preview';

describe('illustrative delivery proof checks', () => {
  const policy = SAMPLE_DELIVERY_POLICY;
  it('checks all five agreed conditions and calculates geodesic distance', () => {
    const proof = sampleDeliveryProof('matching');
    const check = evaluateSampleDeliveryProof(policy, proof);
    expect(check.passes).toBe(true);
    expect(check.checks.every((x) => x.status === 'PASS')).toBe(true);
    expect(distanceMetres(policy.site, proof.position)).toBeCloseTo(111.195, 1);
    expect(distanceMetres(policy.site, policy.site)).toBe(0);
    expect(
      distanceMetres(policy.site, { latitude: 91, longitude: 0 }),
    ).toBeNaN();
  });
  for (const [scenario] of SAMPLE_SCENARIOS.filter(
    ([scenario]) => scenario !== 'matching',
  ))
    it(`blocks the ${scenario} scenario`, () =>
      expect(
        evaluateSampleDeliveryProof(policy, sampleDeliveryProof(scenario))
          .passes,
      ).toBe(false));
  it('honors optional tracking without weakening other checks', () => {
    const optional = { ...policy, trackingRequired: false };
    expect(
      evaluateSampleDeliveryProof(
        optional,
        sampleDeliveryProof('tracking-in-transit'),
      ).passes,
    ).toBe(true);
    expect(
      evaluateSampleDeliveryProof(optional, sampleDeliveryProof('outside-zone'))
        .passes,
    ).toBe(false);
    expect(
      evaluateSampleDeliveryProof(optional, {
        ...sampleDeliveryProof('matching'),
        tracking: undefined,
      }).checks.at(-1)?.status,
    ).toBe('NOT_REQUIRED');
    expect(
      evaluateSampleDeliveryProof(policy, {
        ...sampleDeliveryProof('matching'),
        tracking: undefined,
      }).passes,
    ).toBe(false);
    expect(
      evaluateSampleDeliveryProof(policy, {
        ...sampleDeliveryProof('matching'),
        tracking: { instanceId: 'OTHER', status: 'DELIVERED' },
      }).passes,
    ).toBe(false);
  });
  it('fails closed for missing, inaccurate or malformed location and digest', () => {
    expect(evaluateSampleDeliveryProof(policy, null).passes).toBe(false);
    const sample = sampleDeliveryProof('matching');
    expect(
      evaluateSampleDeliveryProof(policy, { ...sample, accuracyMetres: -1 })
        .passes,
    ).toBe(false);
    expect(
      evaluateSampleDeliveryProof(policy, { ...sample, accuracyMetres: NaN })
        .passes,
    ).toBe(false);
    expect(
      evaluateSampleDeliveryProof(policy, {
        ...sample,
        position: { latitude: Infinity, longitude: 0 },
      }).passes,
    ).toBe(false);
    expect(
      evaluateSampleDeliveryProof(policy, { ...sample, photoDigest: 'bad' })
        .passes,
    ).toBe(false);
  });
  it('binds the sample fingerprint to the actual supplied illustrative photograph', () => {
    const file = readFileSync(
      resolve(
        process.cwd(),
        'apps/web/public/images/acquisition-delivery.webp',
      ),
    );
    expect(createHash('sha256').update(file).digest('hex')).toBe(
      policy.photoDigest,
    );
  });
});
