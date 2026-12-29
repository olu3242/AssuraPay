/**
 * Illustrative proof policy and deterministic checks. This module has no access
 * to device location, external carriers, real photos, or authorization APIs.
 */
export type GeoPoint = { latitude: number; longitude: number };
export type SampleTrackingStatus = 'DELIVERED' | 'IN_TRANSIT' | 'UNAVAILABLE';
export type SampleProof = {
  capturedAt: string;
  position: GeoPoint;
  accuracyMetres: number;
  deliveredQuantity: number;
  packingSlip: string;
  photoDigest: string;
  tracking?: { instanceId: string; status: SampleTrackingStatus };
};
export type SampleProofPolicy = {
  site: GeoPoint;
  radiusMetres: number;
  maxAccuracyMetres: number;
  windowStart: string;
  windowEnd: string;
  orderedQuantity: number;
  packingSlip: string;
  photoDigest: string;
  trackingRequired: boolean;
  trackingInstance: string;
};
export const SAMPLE_DELIVERY_POLICY: SampleProofPolicy = {
  site: { latitude: 41.8781, longitude: -87.6298 },
  radiusMetres: 200,
  maxAccuracyMetres: 50,
  windowStart: '2026-12-28T14:00:00Z',
  windowEnd: '2026-12-28T17:00:00Z',
  orderedQuantity: 24,
  packingSlip: '9918',
  // Digest of the supplied illustrative delivery photograph, not a real delivery.
  photoDigest:
    'a426b5f7bc6278c3d6f8cc56b24fa197a4b6953dee245abfd2e5651e8198d385',
  trackingRequired: true,
  trackingInstance: 'AP-4092-T01',
};
export const SAMPLE_SCENARIOS = [
  ['matching', 'Matching delivery'],
  ['outside-zone', 'Outside delivery zone'],
  ['poor-accuracy', 'Location accuracy too low'],
  ['photo-mismatch', 'Photo fingerprint mismatch'],
  ['short-delivery', 'Missing units'],
  ['tracking-in-transit', 'Shipment still in transit'],
  ['outside-window', 'Outside delivery window'],
] as const;
export type SampleScenario = (typeof SAMPLE_SCENARIOS)[number][0];
export function sampleDeliveryProof(scenario: SampleScenario): SampleProof {
  const sample: SampleProof = {
    capturedAt: '2026-12-28T15:14:00Z',
    position: { latitude: 41.8791, longitude: -87.6298 },
    accuracyMetres: 12,
    deliveredQuantity: 24,
    packingSlip: '9918',
    photoDigest: SAMPLE_DELIVERY_POLICY.photoDigest,
    tracking: {
      instanceId: SAMPLE_DELIVERY_POLICY.trackingInstance,
      status: 'DELIVERED',
    },
  };
  switch (scenario) {
    case 'outside-zone':
      return {
        ...sample,
        position: { latitude: 41.8831, longitude: -87.6298 },
      };
    case 'poor-accuracy':
      return { ...sample, accuracyMetres: 90 };
    case 'photo-mismatch':
      return { ...sample, photoDigest: '0'.repeat(64) };
    case 'short-delivery':
      return { ...sample, deliveredQuantity: 20 };
    case 'tracking-in-transit':
      return {
        ...sample,
        tracking: {
          instanceId: SAMPLE_DELIVERY_POLICY.trackingInstance,
          status: 'IN_TRANSIT',
        },
      };
    case 'outside-window':
      return { ...sample, capturedAt: '2026-12-28T18:00:00Z' };
    default:
      return sample;
  }
}
export type ProofCheck = {
  id: 'location' | 'timestamp' | 'photo' | 'delivery' | 'tracking';
  label: string;
  status: 'PASS' | 'FAIL' | 'NOT_REQUIRED';
  detail: string;
};
function validPoint(point: GeoPoint): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Math.abs(point.latitude) <= 90 &&
    Number.isFinite(point.longitude) &&
    Math.abs(point.longitude) <= 180
  );
}
/** Haversine great-circle distance; NaN fails the proof check. */
export function distanceMetres(a: GeoPoint, b: GeoPoint): number {
  if (!validPoint(a) || !validPoint(b)) return Number.NaN;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude),
    dLon = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371008.8 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
export function evaluateSampleDeliveryProof(
  policy: SampleProofPolicy,
  proof: SampleProof | null,
) {
  const distance = proof
    ? distanceMetres(policy.site, proof.position)
    : Number.NaN;
  const locationOK =
    !!proof &&
    Number.isFinite(distance) &&
    Number.isFinite(proof.accuracyMetres) &&
    proof.accuracyMetres >= 0 &&
    proof.accuracyMetres <= policy.maxAccuracyMetres &&
    distance + proof.accuracyMetres <= policy.radiusMetres;
  const captured = proof ? Date.parse(proof.capturedAt) : Number.NaN;
  const timestampOK =
    Number.isFinite(captured) &&
    captured >= Date.parse(policy.windowStart) &&
    captured <= Date.parse(policy.windowEnd);
  const photoOK =
    !!proof &&
    /^[a-f0-9]{64}$/.test(proof.photoDigest) &&
    proof.photoDigest === policy.photoDigest;
  const deliveryOK =
    !!proof &&
    proof.deliveredQuantity === policy.orderedQuantity &&
    proof.packingSlip === policy.packingSlip;
  const trackingOK =
    !!proof?.tracking &&
    proof.tracking.instanceId === policy.trackingInstance &&
    proof.tracking.status === 'DELIVERED';
  const status = (pass: boolean) =>
    pass ? ('PASS' as const) : ('FAIL' as const);
  const checks: ProofCheck[] = [
    {
      id: 'location',
      label: 'Geocoded delivery site',
      status: status(locationOK),
      detail:
        proof && Number.isFinite(distance)
          ? `${Math.round(distance)} m from Site 04 dock B · ±${proof.accuracyMetres} m accuracy · ${policy.radiusMetres} m radius · ${proof.position.latitude.toFixed(4)}, ${proof.position.longitude.toFixed(4)}`
          : 'No sample location captured',
    },
    {
      id: 'timestamp',
      label: 'Delivery time',
      status: status(timestampOK),
      detail: proof
        ? `${proof.capturedAt.replace('T', ' ').replace('Z', ' UTC')}`
        : 'No sample capture time',
    },
    {
      id: 'photo',
      label: 'Photo fingerprint',
      status: status(photoOK),
      detail: proof
        ? `SHA-256 ${proof.photoDigest.slice(0, 12)}… · illustrative photo`
        : 'No sample photo',
    },
    {
      id: 'delivery',
      label: 'Proof of delivery',
      status: status(deliveryOK),
      detail: proof
        ? `Packing slip #${proof.packingSlip} · ${proof.deliveredQuantity} of ${policy.orderedQuantity} units`
        : 'No sample packing slip',
    },
    {
      id: 'tracking',
      label: 'Shipment tracking instance',
      status: policy.trackingRequired ? status(trackingOK) : 'NOT_REQUIRED',
      detail: policy.trackingRequired
        ? proof?.tracking
          ? `${proof.tracking.instanceId} · ${proof.tracking.status.replaceAll('_', ' ').toLowerCase()}`
          : 'Required tracking event missing'
        : 'Not required by the sample terms',
    },
  ];
  return {
    checks,
    passes: proof !== null && checks.every((check) => check.status !== 'FAIL'),
  };
}
