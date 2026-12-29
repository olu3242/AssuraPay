import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import {
  EvidenceManagementEngine,
  FIELD_DELIVERY_PROOF_KIND,
} from '@assurapay/execution-orchestration';
import type { RequestContext } from '@assurapay/shared';
import {
  captureFieldProof,
  fieldEvidenceVerifier,
  listFieldProofChoices,
  parseFieldPolicy,
  sandboxTracking,
  type PrivateProofStorage,
} from './field-proof';
import { privateFieldStorage } from './private-field-storage';
const seller: RequestContext = {
  actorUserId: 'seller',
  sessionId: 'seller-session',
  identityAssuranceLevel: 'IAL2_VERIFIED',
  tenantId: 'qa-tenant',
  activeWorkspaceId: 'qa-workspace',
  memberships: ['qa-workspace'],
  correlationId: 'test',
};
const buyer = { ...seller, actorUserId: 'buyer', sessionId: 'buyer-session' };
const photo =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AvPcAAAAASUVORK5CYII=';
const now = new Date('2026-12-29T10:00:00Z');
type Proof = Parameters<PrivateProofStorage['put']>[1];
async function fixture(tracking = false) {
  const store = new InMemoryTrustStore(),
    objects = new Map<string, Proof>();
  const storage: PrivateProofStorage = {
    async put(key, data) {
      if (objects.has(key)) throw new Error('DUPLICATE');
      objects.set(key, structuredClone(data));
    },
    async get(key) {
      const result = objects.get(key);
      if (!result) throw new Error('FIELD_PROOF_RECEIPT_UNAVAILABLE');
      return structuredClone(result);
    },
  };
  const add = (collection: string, data: Record<string, unknown>) =>
    store.append(collection, { workspaceId: 'qa-workspace', ...data });
  await add('deliverables', {
    id: 'delivery',
    blueprintId: 'plan',
    status: 'CONFIRMED',
  });
  await add('blueprintMilestones', {
    id: 'milestone',
    blueprintId: 'plan',
    status: 'SCHEDULED',
    deliverableIds: ['delivery'],
  });
  await add('executionWorkspaces', {
    id: 'execution',
    blueprintId: 'plan',
    milestoneId: 'milestone',
    status: 'ACTIVE',
  });
  await add('workItems', {
    id: 'work',
    title: 'QA delivery',
    deliverableId: 'delivery',
    executionWorkspaceId: 'execution',
    assigneeId: 'seller',
    status: 'IN_PROGRESS',
  });
  const engine = new EvidenceManagementEngine(
    store,
    fieldEvidenceVerifier(storage),
  );
  const req = await engine.defineRequirement(buyer, {
    deliverableId: 'delivery',
    kind: FIELD_DELIVERY_PROOF_KIND,
    description: JSON.stringify({
      latitude: 41.8781,
      longitude: -87.6298,
      radiusM: 100,
      ...(tracking ? { trackingInstance: 'qa-track' } : {}),
    }),
    mandatory: true,
  });
  const input = {
    workItemId: 'work',
    deliverableId: 'delivery',
    requirementId: req.id,
    photo,
    mimeType: 'image/png',
    position: {
      latitude: 41.8781,
      longitude: -87.6298,
      accuracyM: 10,
      capturedAt: now.toISOString(),
    },
  };
  const submit = (f: Awaited<ReturnType<typeof captureFieldProof>>['file']) =>
    engine.submit(seller, {
      workItemId: 'work',
      deliverableId: 'delivery',
      files: [f],
    });
  return { store, storage, objects, engine, req, input, submit };
}
const absent = async () => undefined;
describe('private field proof with independent verification', () => {
  it('captures bytes, hashes in the server, binds receipt and checks, then requires another reviewer', async () => {
    const f = await fixture();
    expect(await listFieldProofChoices(f.store, buyer)).toEqual([]);
    expect(await listFieldProofChoices(f.store, seller)).toHaveLength(1);
    const result = await captureFieldProof(
      f.store,
      f.storage,
      absent,
      seller,
      f.input,
      now,
    );
    expect(result.check).toMatchObject({
      photoIntegrity: true,
      locationWithinRadius: true,
      freshAtReceipt: true,
      tracking: 'not-required',
      reviewEligible: true,
    });
    expect(result.file.hash).toMatch(/^[a-f0-9]{64}$/);
    const pkg = await f.submit(result.file);
    await expect(
      f.engine.verify(seller, {
        id: pkg.id,
        decision: 'VERIFIED',
        notes: 'self',
      }),
    ).rejects.toThrow('EVIDENCE_SELF_REVIEW_DENIED');
    expect(
      (
        await f.engine.verify(buyer, {
          id: pkg.id,
          decision: 'VERIFIED',
          notes: 'independently reviewed',
        })
      ).status,
    ).toBe('VERIFIED');
    expect(
      (await f.store.list<{ eventType: string }>('outboxEvents')).filter(
        (e) => e.eventType === 'EvidencePackageVerified',
      ),
    ).toHaveLength(1);
  });
  it.each([
    { latitude: 42 },
    { accuracyM: 101 },
    { capturedAt: '2026-12-29T09:00:00Z' },
  ])(
    'blocks positive review on invalid location or freshness %j',
    async (patch) => {
      const f = await fixture();
      const receipt = await captureFieldProof(
        f.store,
        f.storage,
        absent,
        seller,
        { ...f.input, position: { ...f.input.position, ...patch } },
        now,
      );
      expect(receipt.check.reviewEligible).toBe(false);
      const pkg = await f.submit(receipt.file);
      await expect(
        f.engine.verify(buyer, {
          id: pkg.id,
          decision: 'VERIFIED',
          notes: 'checked',
        }),
      ).rejects.toThrow('FIELD_PROOF_CHECKS_FAILED');
      expect(
        (
          await f.engine.verify(buyer, {
            id: pkg.id,
            decision: 'REJECTED',
            notes: 'new evidence required',
          })
        ).status,
      ).toBe('REJECTED');
    },
  );
  it('requires provider-controlled tracking for configured requirement; fixture is opt-in and scope-bound', async () => {
    const f = await fixture(true);
    const missing = await captureFieldProof(
      f.store,
      f.storage,
      absent,
      seller,
      f.input,
      now,
    );
    expect(missing.check).toMatchObject({
      tracking: 'missing',
      reviewEligible: false,
    });
    const lookup = sandboxTracking({
      VERCEL_ENV: 'preview',
      PAYMENT_MODE: 'sandbox',
      LIVE_PAYMENTS_ENABLED: 'false',
      ASSURAPAY_SANDBOX_TRACKING_TENANT: 'qa-tenant',
      ASSURAPAY_SANDBOX_TRACKING_WORKSPACE: 'qa-workspace',
      ASSURAPAY_SANDBOX_TRACKING_INSTANCE: 'qa-track',
    });
    expect(
      await lookup({ ...seller, activeWorkspaceId: 'other' }, 'qa-track'),
    ).toBeUndefined();
    expect(
      await lookup({ ...seller, tenantId: 'other' }, 'qa-track'),
    ).toBeUndefined();
    const ok = await captureFieldProof(
      f.store,
      f.storage,
      lookup,
      seller,
      f.input,
      now,
    );
    expect(ok.check).toMatchObject({
      tracking: 'sandbox-delivered',
      reviewEligible: true,
    });
  });
  it('refuses forged hashes, user-provided verification, foreign actor, non-image and missing storage', async () => {
    const f = await fixture();
    await expect(
      captureFieldProof(f.store, f.storage, absent, buyer, f.input, now),
    ).rejects.toThrow('FIELD_PROOF_ASSIGNEE_REQUIRED');
    await expect(
      captureFieldProof(
        f.store,
        f.storage,
        absent,
        seller,
        { ...f.input, trackingStatus: 'DELIVERED' },
        now,
      ),
    ).rejects.toThrow('FIELD_PROOF_INPUT_INVALID');
    await expect(
      captureFieldProof(
        f.store,
        f.storage,
        absent,
        seller,
        { ...f.input, photo: 'AAAA'.repeat(25) },
        now,
      ),
    ).rejects.toThrow('FIELD_PROOF_PHOTO_INVALID');
    await expect(
      f.submit({
        requirementId: f.req.id,
        reference: 'https://untrusted.example/photo',
        hash: 'a'.repeat(64),
        mimeType: 'image/png',
      }),
    ).rejects.toThrow('FIELD_PROOF_RECEIPT_REQUIRED');
    const receipt = await captureFieldProof(
      f.store,
      f.storage,
      absent,
      seller,
      f.input,
      now,
    );
    await expect(
      f.submit({ ...receipt.file, hash: 'a'.repeat(64) }),
    ).rejects.toThrow('FIELD_PROOF_RECEIPT_MISMATCH');
    const pkg = await f.submit(receipt.file);
    f.objects.clear();
    await expect(
      f.engine.verify(buyer, {
        id: pkg.id,
        decision: 'VERIFIED',
        notes: 'checked',
      }),
    ).rejects.toThrow('FIELD_PROOF_RECEIPT_UNAVAILABLE');
    expect(() =>
      parseFieldPolicy(
        JSON.stringify({ latitude: 100, longitude: 0, radiusM: 10 }),
      ),
    ).toThrow('FIELD_PROOF_POLICY_INVALID');
  });
  it('leaves a previous reference-only evidence requirement unchanged; typed proof cannot be submitted without an adapter', async () => {
    const f = await fixture();
    const receipt = await captureFieldProof(
      f.store,
      f.storage,
      absent,
      seller,
      f.input,
      now,
    );
    await expect(
      new EvidenceManagementEngine(f.store).submit(seller, {
        workItemId: 'work',
        deliverableId: 'delivery',
        files: [receipt.file],
      }),
    ).rejects.toThrow('FIELD_PROOF_STORAGE_UNCONFIGURED');
  });
  it('uses a dedicated authenticated principal, checks bucket restrictions, and refuses cross-workspace, public and production storage', async () => {
    const tenant = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const workspace = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const principal = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const email = 'storage-machine@example.test';
    const origin = 'https://gpqetmxkwrgntbfoyabr.supabase.co';
    const token = 'fixture.' + Buffer.from(JSON.stringify({
      sub: principal, role: 'authenticated', iss: origin + '/auth/v1',
      exp: Math.floor(Date.now() / 1000) + 3600,
    })).toString('base64url') + '.signature';
    const env = {
      VERCEL_ENV: 'preview',
      SUPABASE_PROJECT_REF: 'gpqetmxkwrgntbfoyabr',
      SUPABASE_URL: origin,
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
      ASSURAPAY_FIELD_PROOF_BUCKET: 'assurapay-field-proof-staging',
      ASSURAPAY_FIELD_PROOF_QA_TENANT: tenant,
      ASSURAPAY_FIELD_PROOF_QA_WORKSPACE: workspace,
      ASSURAPAY_FIELD_PROOF_STORAGE_USER_ID: principal,
      ASSURAPAY_FIELD_PROOF_STORAGE_EMAIL: email,
      ASSURAPAY_FIELD_PROOF_STORAGE_PASSWORD: 'synthetic-fixture-not-a-secret',
    };
    const key = 'v1/' + createHash('sha256').update(JSON.stringify([tenant, workspace])).digest('hex') +
      '/' + 'b'.repeat(64) + '/12345678-1234-4abc-8def-123456789abc.json';
    const session = () => Response.json({ user: { id: principal, email }, access_token: token });
    const bucket = (isPublic = false) => Response.json({
      id: 'assurapay-field-proof-staging', public: isPublic,
      file_size_limit: 3145728, allowed_mime_types: ['application/json'],
    });
    const mock = vi.fn();
    await expect(privateFieldStorage({ ...env, VERCEL_ENV: 'production' }, mock).get(key)).rejects.toThrow('FIELD_PROOF_STORAGE_UNCONFIGURED');
    await expect(privateFieldStorage({ ...env, SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst' }, mock).get(key)).rejects.toThrow('FIELD_PROOF_STORAGE_UNCONFIGURED');
    await expect(privateFieldStorage({ ...env, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_fixture' }, mock).get(key)).rejects.toThrow('FIELD_PROOF_STORAGE_UNCONFIGURED');
    await expect(privateFieldStorage(env, mock).get('v1/' + 'f'.repeat(64) + key.slice(67))).rejects.toThrow('FIELD_PROOF_REFERENCE_INVALID');
    expect(mock).not.toHaveBeenCalled();
    mock.mockResolvedValueOnce(Response.json({ user: { id: workspace, email }, access_token: token }));
    await expect(privateFieldStorage(env, mock).get(key)).rejects.toThrow('FIELD_PROOF_STORAGE_UNAVAILABLE');
    expect(mock).toHaveBeenCalledTimes(1);
    mock.mockClear();
    mock.mockResolvedValueOnce(session()).mockResolvedValueOnce(bucket(true));
    await expect(privateFieldStorage(env, mock).get(key)).rejects.toThrow('FIELD_PROOF_STORAGE_PRIVATE_REQUIRED');
    expect(mock).toHaveBeenCalledTimes(2);
    mock.mockClear();
    mock.mockResolvedValueOnce(session()).mockResolvedValueOnce(bucket()).mockResolvedValueOnce(Response.json({ version: 1 }));
    expect(await privateFieldStorage(env, mock).get(key)).toMatchObject({ version: 1 });
    expect(mock.mock.calls[0][0]).toBe(origin + '/auth/v1/token?grant_type=password');
    expect(mock.mock.calls[1][0]).toContain('/bucket/assurapay-field-proof-staging');
    expect(mock.mock.calls[2][0]).toContain('/object/authenticated/assurapay-field-proof-staging/' + key);
    expect(mock.mock.calls[2][1].headers).toEqual({
      apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token,
    });
    expect(JSON.stringify(mock.mock.calls.slice(1))).not.toContain(env.ASSURAPAY_FIELD_PROOF_STORAGE_PASSWORD);
  });
});
