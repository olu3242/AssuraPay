import { createHash, randomUUID } from 'node:crypto';
import {
  FIELD_DELIVERY_PROOF_KIND,
  assertEvidenceWorkBinding,
  type EvidenceFile,
  type EvidenceRequirement,
  type FieldEvidenceVerifier,
} from '@assurapay/execution-orchestration';
import {
  requireActiveWorkspace,
  type RequestContext,
  type TrustPersistence,
} from '@assurapay/shared';

const MAX_BYTES = 2_000_000;
const sha = (data: string | Uint8Array) =>
  createHash('sha256').update(data).digest('hex');
const valid = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
type Position = {
  latitude: number;
  longitude: number;
  accuracyM: number;
  capturedAt: string;
};
export type FieldPolicy = {
  latitude: number;
  longitude: number;
  radiusM: number;
  trackingInstance?: string;
};
type Tracking = {
  source: 'sandbox-fixture';
  instance: string;
  status: 'DELIVERED' | 'IN_TRANSIT';
  checkedAt: string;
};
type Proof = {
  version: 1;
  tenantId: string;
  workspaceId: string;
  actorId: string;
  workItemId: string;
  deliverableId: string;
  requirementId: string;
  policyHash: string;
  receivedAt: string;
  position: Position;
  photo: string;
  photoHash: string;
  mimeType: 'image/jpeg' | 'image/png';
  tracking?: Tracking;
};
export type ProofCheck = {
  photoIntegrity: boolean;
  locationWithinRadius: boolean;
  distanceM: number;
  accuracyM: number;
  freshAtReceipt: boolean;
  tracking:
    'not-required' | 'missing' | 'sandbox-delivered' | 'sandbox-in-transit';
  reviewEligible: boolean;
};
export interface PrivateProofStorage {
  put(key: string, proof: Proof): Promise<void>;
  get(key: string): Promise<Proof>;
}
export type TrackingLookup = (
  context: RequestContext,
  instance: string,
) => Promise<Tracking | undefined>;

export function parseFieldPolicy(description: string): FieldPolicy {
  try {
    const p = JSON.parse(description) as FieldPolicy;
    if (
      !p ||
      Array.isArray(p) ||
      Object.keys(p).some(
        (key) =>
          !['latitude', 'longitude', 'radiusM', 'trackingInstance'].includes(
            key,
          ),
      ) ||
      !valid(p.latitude, -90, 90) ||
      !valid(p.longitude, -180, 180) ||
      !valid(p.radiusM, 25, 10000) ||
      (p.trackingInstance !== undefined &&
        (typeof p.trackingInstance !== 'string' ||
          !/^[A-Za-z0-9_-]{1,100}$/.test(p.trackingInstance)))
    )
      throw new Error();
    return p;
  } catch {
    throw new Error('FIELD_PROOF_POLICY_INVALID');
  }
}
function position(value: unknown): Position {
  const p = value as Position;
  if (
    !p ||
    typeof p !== 'object' ||
    Object.keys(p).length !== 4 ||
    !valid(p.latitude, -90, 90) ||
    !valid(p.longitude, -180, 180) ||
    !valid(p.accuracyM, 1, 20000) ||
    typeof p.capturedAt !== 'string' ||
    !Number.isFinite(Date.parse(p.capturedAt))
  )
    throw new Error('FIELD_PROOF_POSITION_INVALID');
  return {
    latitude: p.latitude,
    longitude: p.longitude,
    accuracyM: p.accuracyM,
    capturedAt: p.capturedAt,
  };
}
function photo(value: unknown, mime: unknown): Buffer {
  if (
    typeof value !== 'string' ||
    value.length > Math.ceil(MAX_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    throw new Error('FIELD_PROOF_PHOTO_INVALID');
  const bytes = Buffer.from(value, 'base64');
  if (
    bytes.length < 32 ||
    bytes.length > MAX_BYTES ||
    bytes.toString('base64') !== value
  )
    throw new Error('FIELD_PROOF_PHOTO_INVALID');
  // Bounded signature/structure checks, not forensic authenticity or malware certification.
  if (mime === 'image/png') {
    if (
      !bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      bytes.readUInt32BE(8) !== 13
    )
      throw new Error('FIELD_PROOF_PHOTO_INVALID');
    const w = bytes.readUInt32BE(16),
      h = bytes.readUInt32BE(20);
    if (!valid(w, 1, 10000) || !valid(h, 1, 10000) || w * h > 25_000_000)
      throw new Error('FIELD_PROOF_PHOTO_INVALID');
    let offset = 8,
      idat = false,
      end = false;
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset),
        tag = bytes.toString('ascii', offset + 4, offset + 8);
      if (length > MAX_BYTES || offset + 12 + length > bytes.length)
        throw new Error('FIELD_PROOF_PHOTO_INVALID');
      if (tag === 'IDAT') idat = true;
      offset += 12 + length;
      if (tag === 'IEND') {
        end = length === 0 && offset === bytes.length;
        break;
      }
    }
    if (!idat || !end) throw new Error('FIELD_PROOF_PHOTO_INVALID');
  } else if (mime === 'image/jpeg') {
    if (
      bytes[0] !== 255 ||
      bytes[1] !== 216 ||
      bytes.at(-2) !== 255 ||
      bytes.at(-1) !== 217
    )
      throw new Error('FIELD_PROOF_PHOTO_INVALID');
    let offset = 2,
      dimensions = false,
      scan = false;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 255) throw new Error('FIELD_PROOF_PHOTO_INVALID');
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (offset + 2 > bytes.length) break;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length)
        throw new Error('FIELD_PROOF_PHOTO_INVALID');
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        if (length < 8) throw new Error('FIELD_PROOF_PHOTO_INVALID');
        const h = bytes.readUInt16BE(offset + 3),
          w = bytes.readUInt16BE(offset + 5);
        dimensions =
          valid(w, 1, 10000) && valid(h, 1, 10000) && w * h <= 25_000_000;
      }
      if (marker === 0xda) {
        scan = offset + length < bytes.length - 2;
        break;
      }
      offset += length;
    }
    if (!dimensions || !scan) throw new Error('FIELD_PROOF_PHOTO_INVALID');
  } else throw new Error('FIELD_PROOF_PHOTO_INVALID');
  return bytes;
}
export function checkFieldProof(policy: FieldPolicy, proof: Proof): ProofCheck {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((proof.position.latitude - policy.latitude) * rad) / 2) ** 2 +
    Math.cos(policy.latitude * rad) *
      Math.cos(proof.position.latitude * rad) *
      Math.sin(((proof.position.longitude - policy.longitude) * rad) / 2) ** 2;
  const distance =
    6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
  const locationWithinRadius =
    distance + proof.position.accuracyM <= policy.radiusM;
  const age =
    Date.parse(proof.receivedAt) - Date.parse(proof.position.capturedAt);
  const freshAtReceipt = age >= -30_000 && age <= 10 * 60_000;
  const photoIntegrity =
    sha(photo(proof.photo, proof.mimeType)) === proof.photoHash;
  const tracking = !policy.trackingInstance
    ? 'not-required'
    : proof.tracking?.instance !== policy.trackingInstance ||
        proof.tracking.source !== 'sandbox-fixture'
      ? 'missing'
      : proof.tracking.status === 'DELIVERED'
        ? 'sandbox-delivered'
        : 'sandbox-in-transit';
  return {
    photoIntegrity,
    locationWithinRadius,
    distanceM: Math.round(distance),
    accuracyM: proof.position.accuracyM,
    freshAtReceipt,
    tracking,
    reviewEligible:
      photoIntegrity &&
      locationWithinRadius &&
      freshAtReceipt &&
      ['not-required', 'sandbox-delivered'].includes(tracking),
  };
}
function objectKey(
  context: RequestContext,
  workItemId: string,
  receiptId: string,
) {
  requireActiveWorkspace(context);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      receiptId,
    )
  )
    throw new Error('FIELD_PROOF_REFERENCE_INVALID');
  return (
    'v1/' +
    sha(JSON.stringify([context.tenantId, context.activeWorkspaceId])) +
    '/' +
    sha(workItemId) +
    '/' +
    receiptId +
    '.json'
  );
}
async function linkedRequirement(
  store: TrustPersistence,
  context: RequestContext,
  workItemId: string,
  requirementId: string,
  deliverableId: string,
) {
  requireActiveWorkspace(context);
  const item = await assertEvidenceWorkBinding(
    store,
    context,
    workItemId,
    deliverableId,
  );
  const requirement = (
    await store.list<EvidenceRequirement>('evidenceRequirements')
  ).find(
    (row) =>
      row.id === requirementId &&
      row.workspaceId === context.activeWorkspaceId &&
      row.deliverableId === deliverableId &&
      row.kind === FIELD_DELIVERY_PROOF_KIND,
  );
  if (!requirement) throw new Error('FIELD_PROOF_REQUIREMENT_MISMATCH');
  return {
    item,
    requirement,
    policy: parseFieldPolicy(requirement.description),
  };
}
export async function captureFieldProof(
  store: TrustPersistence,
  storage: PrivateProofStorage,
  lookup: TrackingLookup,
  context: RequestContext,
  input: unknown,
  now = new Date(),
) {
  const body = input as {
    workItemId: string;
    deliverableId: string;
    requirementId: string;
    position: unknown;
    photo: string;
    mimeType: 'image/jpeg' | 'image/png';
  };
  const keys = [
    'workItemId',
    'deliverableId',
    'requirementId',
    'position',
    'photo',
    'mimeType',
  ];
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(body, k)) ||
    [body.workItemId, body.deliverableId, body.requirementId].some(
      (k) => typeof k !== 'string' || !k.trim() || k.length > 128,
    )
  )
    throw new Error('FIELD_PROOF_INPUT_INVALID');
  const { item, requirement, policy } = await linkedRequirement(
    store,
    context,
    body.workItemId,
    body.requirementId,
    body.deliverableId,
  );
  if (item.assigneeId !== context.actorUserId)
    throw new Error('FIELD_PROOF_ASSIGNEE_REQUIRED');
  const actualPosition = position(body.position),
    bytes = photo(body.photo, body.mimeType);
  const proof: Proof = {
    version: 1,
    tenantId: context.tenantId!,
    workspaceId: context.activeWorkspaceId!,
    actorId: context.actorUserId,
    workItemId: item.id,
    deliverableId: body.deliverableId,
    requirementId: requirement.id,
    policyHash: sha(requirement.description),
    receivedAt: now.toISOString(),
    position: actualPosition,
    photo: bytes.toString('base64'),
    photoHash: sha(bytes),
    mimeType: body.mimeType,
  };
  if (policy.trackingInstance)
    proof.tracking = await lookup(context, policy.trackingInstance);
  const check = checkFieldProof(policy, proof);
  const receipt = randomUUID();
  await storage.put(objectKey(context, item.id, receipt), proof);
  const file: EvidenceFile = {
    requirementId: requirement.id,
    reference: 'field-proof:v1:' + receipt,
    hash: proof.photoHash,
    mimeType: proof.mimeType,
  };
  await store.audit({
    tenantId: context.tenantId,
    workspaceId: context.activeWorkspaceId,
    actorId: context.actorUserId,
    eventType: 'FieldProofCaptured',
    aggregateType: 'WorkItem',
    aggregateId: item.id,
    correlationId: context.correlationId,
    metadata: {
      receiptId: receipt,
      requirementId: requirement.id,
      photoHash: file.hash,
      eligibleForReview: check.reviewEligible,
      tracking: check.tracking,
    },
  });
  return { file, check };
}
export async function readFieldProof(
  storage: PrivateProofStorage,
  input: Parameters<FieldEvidenceVerifier>[0],
) {
  const { context, workItemId, deliverableId, requirement, file, mode } = input;
  if (!file.reference.startsWith('field-proof:v1:'))
    throw new Error('FIELD_PROOF_RECEIPT_REQUIRED');
  const proof = await storage.get(
    objectKey(
      context,
      workItemId,
      file.reference.slice('field-proof:v1:'.length),
    ),
  );
  if (
    !proof ||
    proof.version !== 1 ||
    proof.tenantId !== context.tenantId ||
    proof.workspaceId !== context.activeWorkspaceId ||
    proof.workItemId !== workItemId ||
    proof.deliverableId !== deliverableId ||
    proof.requirementId !== requirement.id ||
    proof.policyHash !== sha(requirement.description) ||
    file.hash !== proof.photoHash ||
    file.mimeType !== proof.mimeType ||
    (mode === 'submit' && proof.actorId !== context.actorUserId)
  )
    throw new Error('FIELD_PROOF_RECEIPT_MISMATCH');
  const check = checkFieldProof(
    parseFieldPolicy(requirement.description),
    proof,
  );
  if (!check.photoIntegrity) throw new Error('FIELD_PROOF_INTEGRITY_FAILED');
  return { proof, check };
}
export const fieldEvidenceVerifier =
  (storage: PrivateProofStorage): FieldEvidenceVerifier =>
  async (input) => {
    const { check } = await readFieldProof(storage, input);
    if (input.mode === 'review' && !check.reviewEligible)
      throw new Error('FIELD_PROOF_CHECKS_FAILED');
  };

/** Synthetic carrier result only for an explicitly allowlisted staging workspace and fixture instance.
 * It never calls a carrier or represents a physical delivery. No caller can choose the status. */
export function sandboxTracking(
  env: Record<string, string | undefined>,
): TrackingLookup {
  return async (context, instance) =>
    env.VERCEL_ENV === 'preview' &&
    env.PAYMENT_MODE === 'sandbox' &&
    env.LIVE_PAYMENTS_ENABLED === 'false' &&
    !!env.ASSURAPAY_SANDBOX_TRACKING_TENANT &&
    env.ASSURAPAY_SANDBOX_TRACKING_TENANT === context.tenantId &&
    env.ASSURAPAY_SANDBOX_TRACKING_WORKSPACE === context.activeWorkspaceId &&
    !!env.ASSURAPAY_SANDBOX_TRACKING_WORKSPACE &&
    env.ASSURAPAY_SANDBOX_TRACKING_INSTANCE === instance
      ? {
          source: 'sandbox-fixture',
          instance,
          status: 'DELIVERED',
          checkedAt: new Date().toISOString(),
        }
      : undefined;
}

export async function listFieldProofChoices(
  store: TrustPersistence,
  context: RequestContext,
) {
  requireActiveWorkspace(context);
  const items = (
    await store.list<import('@assurapay/execution-orchestration').WorkItem>(
      'workItems',
    )
  ).filter(
    (item) =>
      item.workspaceId === context.activeWorkspaceId &&
      item.assigneeId === context.actorUserId &&
      ['IN_PROGRESS', 'SUBMITTED'].includes(item.status),
  );
  const requirements = (
    await store.list<EvidenceRequirement>('evidenceRequirements')
  ).filter(
    (req) =>
      req.workspaceId === context.activeWorkspaceId &&
      req.kind === FIELD_DELIVERY_PROOF_KIND,
  );
  const choices: {
    workItemId: string;
    deliverableId: string;
    requirementId: string;
    label: string;
    trackingRequired: boolean;
  }[] = [];
  for (const item of items) {
    for (const requirement of requirements.filter(
      (req) => req.deliverableId === item.deliverableId,
    )) {
      try {
        const { policy } = await linkedRequirement(
          store,
          context,
          item.id,
          requirement.id,
          item.deliverableId,
        );
        choices.push({
          workItemId: item.id,
          deliverableId: item.deliverableId,
          requirementId: requirement.id,
          label: item.title,
          trackingRequired: !!policy.trackingInstance,
        });
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !/^(EVIDENCE_|FIELD_PROOF_|NOT_FOUND)/.test(error.message)
        )
          throw error;
      }
      if (choices.length >= 50) return choices;
    }
  }
  return choices;
}
