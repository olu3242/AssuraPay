import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { EvidenceManagementEngine } from './index';

const seller = {
  actorUserId: 'seller',
  sessionId: 'seller-session',
  identityAssuranceLevel: 'IAL2_VERIFIED' as const,
  activeWorkspaceId: 'workspace-a',
  tenantId: 'tenant-a',
  memberships: ['workspace-a'],
  correlationId: 'evidence-test',
};
const buyer = { ...seller, actorUserId: 'buyer', sessionId: 'buyer-session' };
const outsider = {
  ...seller,
  activeWorkspaceId: 'workspace-b',
  tenantId: 'tenant-b',
  memberships: ['workspace-b'],
};
async function fixture() {
  const store = new InMemoryTrustStore();
  await store.append('deliverables', {
    id: 'delivery-a',
    workspaceId: 'workspace-a',
    blueprintId: 'blueprint-a',
    status: 'CONFIRMED',
  });
  await store.append('deliverables', {
    id: 'delivery-other',
    workspaceId: 'workspace-a',
    blueprintId: 'blueprint-a',
    status: 'CONFIRMED',
  });
  await store.append('deliverables', {
    id: 'delivery-b',
    workspaceId: 'workspace-b',
    blueprintId: 'blueprint-b',
    status: 'CONFIRMED',
  });
  await store.append('blueprintMilestones', {
    id: 'milestone-a',
    workspaceId: 'workspace-a',
    blueprintId: 'blueprint-a',
    deliverableIds: ['delivery-a'],
    status: 'SCHEDULED',
  });
  await store.append('executionWorkspaces', {
    id: 'exec-a',
    workspaceId: 'workspace-a',
    blueprintId: 'blueprint-a',
    milestoneId: 'milestone-a',
    status: 'ACTIVE',
  });
  await store.append('workItems', {
    id: 'work-a',
    workspaceId: 'workspace-a',
    deliverableId: 'delivery-a',
    executionWorkspaceId: 'exec-a',
    assigneeId: 'seller',
    status: 'IN_PROGRESS',
  });
  const engine = new EvidenceManagementEngine(store);
  const req = await engine.defineRequirement(buyer, {
    deliverableId: 'delivery-a',
    kind: 'PHOTO',
    description: 'Delivery photo reference',
    mandatory: true,
  });
  const file = {
    requirementId: req.id,
    reference: 'secure://photo-reference',
    hash: 'a'.repeat(64),
    mimeType: 'image/jpeg',
  };
  const input = {
    workItemId: 'work-a',
    deliverableId: 'delivery-a',
    files: [file],
  };
  return { store, engine, req, file, input };
}
describe('authenticated evidence boundary', () => {
  it('binds server-owned identity, scope, work and digest and emits positive review only for independent buyer', async () => {
    const { engine, store, input } = await fixture();
    const pkg = await engine.submit(seller, input);
    expect(pkg).toMatchObject({
      workspaceId: 'workspace-a',
      status: 'SUBMITTED',
      chainOfCustody: [{ actorId: 'seller', action: 'SUBMITTED' }],
    });
    await expect(
      engine.verify(seller, {
        id: pkg.id,
        decision: 'VERIFIED',
        notes: 'self',
      }),
    ).rejects.toThrow('EVIDENCE_SELF_REVIEW_DENIED');
    const received = await engine.verify(buyer, {
      id: pkg.id,
      decision: 'VERIFIED',
      notes: 'Reviewed the reference and receipt',
    });
    expect(received.status).toBe('VERIFIED');
    expect(received.chainOfCustody.map((x) => x.actorId)).toEqual([
      'seller',
      'buyer',
    ]);
    expect(
      (await store.list<{ eventType: string }>('outboxEvents')).filter(
        (e) => e.eventType === 'EvidencePackageVerified',
      ),
    ).toHaveLength(1);
  });
  it('rejects caller-injected workspace, audit history, unknown fields and status', async () => {
    const { engine, store, input, req } = await fixture();
    for (const injected of [
      { workspaceId: 'workspace-b' },
      { id: 'chosen-id' },
      { status: 'VERIFIED' },
      { chainOfCustody: [] },
    ]) {
      await expect(
        engine.submit(seller, { ...input, ...injected }),
      ).rejects.toThrow('EVIDENCE_SUBMISSION_INVALID');
    }
    const malicious = {
      deliverableId: req.deliverableId,
      kind: 'PHOTO',
      description: 'Other',
      mandatory: true,
      workspaceId: 'workspace-b',
    };
    await expect(engine.defineRequirement(buyer, malicious)).rejects.toThrow(
      'EVIDENCE_REQUIREMENT_INVALID',
    );
    expect(await store.list('evidencePackages')).toHaveLength(0);
  });
  it('rejects cross-workspace references and same-workspace deliverable mismatches', async () => {
    const { engine, input } = await fixture();
    await expect(engine.submit(outsider, input)).rejects.toThrow('NOT_FOUND');
    await expect(
      engine.submit(seller, { ...input, deliverableId: 'delivery-other' }),
    ).rejects.toThrow('EVIDENCE_DELIVERABLE_MISMATCH');
    await expect(
      engine.defineRequirement(buyer, {
        deliverableId: 'delivery-b',
        kind: 'PHOTO',
        description: 'Invalid',
        mandatory: true,
      }),
    ).rejects.toThrow('NOT_FOUND');
    const pkg = await engine.submit(seller, input);
    await expect(
      engine.verify(outsider, {
        id: pkg.id,
        decision: 'VERIFIED',
        notes: 'foreign',
      }),
    ).rejects.toThrow('NOT_FOUND');
  });
  it('rejects malformed file records, arbitrary digests, duplicate references and unknown requirements', async () => {
    const { engine, file, input } = await fixture();
    for (const bad of [
      { ...file, hash: 'not-a-digest' },
      { ...file, mimeType: 'image/jpeg; unsafe' },
      { ...file, reference: '' },
      { ...file, verified: true },
    ]) {
      await expect(
        engine.submit(seller, { ...input, files: [bad] }),
      ).rejects.toThrow('EVIDENCE_FILE_INVALID');
    }
    await expect(
      engine.submit(seller, { ...input, files: [file, file] }),
    ).rejects.toThrow('EVIDENCE_FILE_DUPLICATE');
    await expect(
      engine.submit(seller, {
        ...input,
        files: [{ ...file, requirementId: 'foreign' }],
      }),
    ).rejects.toThrow('REQUIREMENT_NOT_FOUND');
  });
  it('denies the work assignee even when another actor submitted evidence and blocks newly missing requirements', async () => {
    const { engine, input } = await fixture();
    const colleague = { ...seller, actorUserId: 'colleague' };
    const pkg = await engine.submit(colleague, input);
    await expect(
      engine.verify(seller, {
        id: pkg.id,
        decision: 'VERIFIED',
        notes: 'assignee',
      }),
    ).rejects.toThrow('EVIDENCE_SELF_REVIEW_DENIED');
    await engine.defineRequirement(buyer, {
      deliverableId: 'delivery-a',
      kind: 'RECEIPT',
      description: 'Required receipt',
      mandatory: true,
    });
    await expect(
      engine.verify(buyer, {
        id: pkg.id,
        decision: 'VERIFIED',
        notes: 'incomplete',
      }),
    ).rejects.toThrow('MANDATORY_EVIDENCE_MISSING');
    expect(
      (
        await engine.verify(buyer, {
          id: pkg.id,
          decision: 'REJECTED',
          notes: 'Delivery receipt missing',
        })
      ).status,
    ).toBe('REJECTED');
  });
  it('never advances the positive workflow on rejection or an invalid decision', async () => {
    const { engine, store, input } = await fixture();
    const pkg = await engine.submit(seller, input);
    await expect(
      engine.verify(buyer, {
        id: pkg.id,
        decision: 'APPROVED' as 'VERIFIED',
        notes: 'wrong status',
      }),
    ).rejects.toThrow('EVIDENCE_REVIEW_INVALID');
    await engine.verify(buyer, {
      id: pkg.id,
      decision: 'REJECTED',
      notes: 'Photo contents do not match',
    });
    const events = await store.list<{ eventType: string }>('outboxEvents');
    expect(
      events.filter((e) => e.eventType === 'EvidencePackageVerified'),
    ).toHaveLength(0);
    expect(
      events.filter((e) => e.eventType === 'EvidencePackageRejected'),
    ).toHaveLength(1);
  });
  it('blocks positive review when work is cancelled or the execution is suspended', async () => {
    const { engine, store, input } = await fixture();
    const pkg = await engine.submit(seller, input);
    const [execution] = await store.list<
      Record<string, unknown> & { id: string }
    >('executionWorkspaces');
    await store.replace('executionWorkspaces', {
      ...execution,
      status: 'SUSPENDED',
    });
    await expect(
      engine.verify(buyer, {
        id: pkg.id,
        decision: 'VERIFIED',
        notes: 'suspended',
      }),
    ).rejects.toThrow('EVIDENCE_WORK_NOT_READY');
    await expect(engine.submit(seller, input)).rejects.toThrow(
      'EVIDENCE_WORK_NOT_READY',
    );
  });
  it('rejects mismatched milestone membership even within one blueprint', async () => {
    const { engine, store, input } = await fixture();
    const [milestone] = await store.list<
      Record<string, unknown> & { id: string }
    >('blueprintMilestones');
    await store.replace('blueprintMilestones', {
      ...milestone,
      deliverableIds: ['delivery-other'],
    });
    await expect(engine.submit(seller, input)).rejects.toThrow(
      'EVIDENCE_MILESTONE_MISMATCH',
    );
  });
});
