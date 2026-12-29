import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { RequestContext } from '@assurapay/shared';
import {
  COMMERCIAL_COMMITMENT_FLOW_V1,
  COMMERCIAL_COMMITMENT_FLOW_V2,
  FlowOrchestrator,
  FlowRegistry,
  FlowSignalRelay,
} from './index';

const ctx: RequestContext = {
  actorUserId: 'buyer',
  sessionId: 'buyer-session',
  identityAssuranceLevel: 'IAL2_VERIFIED',
  activeWorkspaceId: 'qa',
  tenantId: 'test-tenant',
  memberships: ['qa'],
  correlationId: 'buyer-request',
};

async function fixture() {
  const store = new InMemoryTrustStore();
  const registry = new FlowRegistry();
  registry.register(COMMERCIAL_COMMITMENT_FLOW_V1);
  registry.register(COMMERCIAL_COMMITMENT_FLOW_V2);
  const engine = new FlowOrchestrator(store, registry);
  const relay = new FlowSignalRelay(store, engine, registry);
  const row = (id: string, fields: Record<string, unknown> = {}) => ({
    id,
    workspaceId: 'qa',
    tenantId: 'test-tenant',
    ...fields,
  });
  const add = (
    collection: string,
    id: string,
    fields: Record<string, unknown> = {},
  ) => store.append(collection, row(id, fields));
  await add('agreements', 'agreement', { status: 'EXECUTED' });
  await add('agreements', 'other-agreement', { status: 'EXECUTED' });
  await add('performanceBlueprints', 'blueprint', {
    contractId: 'agreement',
    contractVersionId: 'document',
    agreementIntelligenceVersionId: 'intel',
    status: 'ACTIVE',
  });
  await add('blueprintMilestones', 'milestone', { blueprintId: 'blueprint' });
  await add('executionWorkspaces', 'execution', {
    milestoneId: 'milestone',
    blueprintId: 'blueprint',
    status: 'ACTIVE',
  });
  await add('workItems', 'work-a', {
    executionWorkspaceId: 'execution',
    deliverableId: 'deliverable-a',
  });
  await add('workItems', 'work-b', {
    executionWorkspaceId: 'execution',
    deliverableId: 'deliverable-b',
  });
  await add('workItems', 'foreign', {
    executionWorkspaceId: 'execution',
    deliverableId: 'deliverable-a',
    tenantId: 'foreign-tenant',
  });
  await add('documentVersions', 'authoring-document', {
    contractId: 'agreement',
    contentHash: 'a'.repeat(64),
    status: 'APPROVED',
  });
  await add('signaturePackages', 'signature', {
    contractId: 'agreement',
    documentVersionId: 'authoring-document',
    documentHash: 'a'.repeat(64),
    status: 'COMPLETED',
  });
  await add('agreementExecutionCertificates', 'agreement-cert', {
    contractId: 'agreement',
    packageId: 'signature',
    documentHash: 'a'.repeat(64),
    status: 'VALID',
  });
  await add('contractVersionsV2', 'document', {
    contractId: 'agreement',
    executionCertificateId: 'agreement-cert',
    documentHash: 'a'.repeat(64),
    status: 'ACTIVE',
  });
  await add('agreementIntelligenceVersions', 'intel', {
    contractId: 'agreement',
    contractVersionId: 'document',
    status: 'PUBLISHED',
  });
  await add('dodPackages', 'dod', {
    milestoneId: 'milestone',
    status: 'PUBLISHED',
  });
  for (const suffix of ['a', 'b']) {
    await add('evidencePackages', `evidence-${suffix}`, {
      workItemId: `work-${suffix}`,
      deliverableId: `deliverable-${suffix}`,
      status: 'VERIFIED',
    });
    await add('validationTests', `test-${suffix}`, {
      workItemId: `work-${suffix}`,
      evidencePackageId: `evidence-${suffix}`,
      result: 'PASS',
    });
    await add('acceptanceDecisions', `accept-${suffix}`, {
      workItemId: `work-${suffix}`,
      status: 'ACTIVE',
      decision: 'FULL',
    });
    await add('completionCertificates', `certificate-${suffix}`, {
      workItemId: `work-${suffix}`,
      milestoneId: 'milestone',
      acceptanceDecisionId: `accept-${suffix}`,
      status: 'CERTIFIED',
    });
    await add('paymentEligibilities', `eligibility-${suffix}`, {
      milestoneId: 'milestone',
      completionCertificateId: `certificate-${suffix}`,
      eligible: true,
    });
    await add('financialEntitlements', `entitlement-${suffix}`, {
      milestoneId: 'milestone',
      paymentEligibilityId: `eligibility-${suffix}`,
      status: 'CONFIRMED',
    });
    await add('invoices', `invoice-${suffix}`, {
      financialEntitlementId: `entitlement-${suffix}`,
      status: 'APPROVED',
    });
    await add('releaseRequests', `release-${suffix}`, {
      milestoneId: 'milestone',
      financialEntitlementId: `entitlement-${suffix}`,
      invoiceId: `invoice-${suffix}`,
      status: 'CONDITIONS_MET',
    });
    await add('authorizationDecisions', `auth-${suffix}`, {
      releaseRequestId: `release-${suffix}`,
      status: 'AUTHORIZED',
    });
    await add('paymentInstructions', `instruction-${suffix}`, {
      releaseRequestId: `release-${suffix}`,
      status: 'SETTLED',
    });
    await add('reconciliationRecords', `reconcile-${suffix}`, {
      paymentInstructionId: `instruction-${suffix}`,
      matched: true,
    });
  }
  await add('finalSettlementAccounts', 'final', {
    milestoneId: 'milestone',
    status: 'CLOSED',
    outstandingAmountMinor: 0,
  });
  const emitted = async (
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    payload: Record<string, unknown> = {},
    actor = 'seller',
  ) =>
    store.emit({
      tenantId: ctx.tenantId,
      workspaceId: ctx.activeWorkspaceId,
      aggregateType,
      aggregateId,
      eventType,
      eventVersion: 1,
      payload,
      correlationId: `${actor}-different-${aggregateId}`,
    });
  const initial = async () => {
    await emitted(
      'ExecutionCertificateIssued',
      'ExecutionCertificate',
      'agreement-cert',
      {},
      'legal',
    );
    await emitted(
      'AgreementIntelligencePublished',
      'AgreementIntelligenceVersion',
      'intel',
      {},
      'analyst',
    );
    // Published before blueprint activation in the actual engine. Replay catches this on the next pass.
    await emitted(
      'DefinitionOfDonePublished',
      'DodPackage',
      'dod',
      {},
      'planner',
    );
    await emitted(
      'PerformanceBlueprintActivated',
      'PerformanceBlueprint',
      'blueprint',
      {},
      'planner',
    );
    await emitted(
      'ExecutionWorkspaceActivated',
      'ExecutionWorkspace',
      'execution',
      {},
      'seller',
    );
  };
  const step = async (flow: string, id: string) =>
    (await engine.steps(ctx, flow)).find((x) => x.stepDefinitionId === id)
      ?.state;
  return { store, registry, engine, relay, row, add, emitted, initial, step };
}

describe('canonical work-item tracking: committed records across independent requests', () => {
  it('replays all 14 milestones across separate request correlations, fans shared ancestor events out, and never moves a sibling release', async () => {
    const { store, registry, engine, relay, emitted, initial, step } =
      await fixture();
    await initial();
    const a = await engine.startCommercialTracking(ctx, 'agreement', 'work-a');
    const b = await engine.startCommercialTracking(
      { ...ctx, actorUserId: 'seller', correlationId: 'seller-start' },
      'agreement',
      'work-b',
    );
    await relay.drain(ctx);
    expect(await step(a.id, 'execution')).toBe('COMPLETED');
    expect(await step(b.id, 'execution')).toBe('COMPLETED');
    const stages = [
      ['EvidencePackageVerified', 'EvidencePackage', 'evidence-a'],
      ['ValidationTestRecorded', 'ValidationTest', 'test-a'],
      ['CompletionCertificateIssued', 'CompletionCertificate', 'certificate-a'],
      ['PaymentEligibilityAssessed', 'PaymentEligibility', 'eligibility-a'],
      [
        'ReleaseRequestEvaluated',
        'ReleaseRequest',
        'release-a',
        { status: 'CONDITIONS_MET' },
      ],
      ['AuthorizationGranted', 'AuthorizationDecision', 'auth-a'],
      ['PaymentInstructionSubmitted', 'PaymentInstruction', 'instruction-a'],
      ['ReconciliationRecorded', 'ReconciliationRecord', 'reconcile-a'],
      ['FinalSettlementAccountClosed', 'FinalSettlementAccount', 'final'],
    ] as const;
    for (const [name, type, id, payload] of stages)
      await emitted(
        name,
        type,
        id,
        payload ?? {},
        name.includes('Authorization') ? 'independent-finance' : 'seller',
      );
    // Fresh engine/relay simulates process restart and different authorized worker identity.
    const replacement = new FlowOrchestrator(store, registry);
    const restarted = new FlowSignalRelay(store, replacement, registry);
    await restarted.drain({
      ...ctx,
      actorUserId: 'worker',
      correlationId: 'worker-run',
    });
    expect((await replacement.get(ctx, a.id)).state).toBe('COMPLETED');
    expect((await replacement.steps(ctx, a.id)).map((x) => x.state)).toEqual(
      Array(14).fill('COMPLETED'),
    );
    expect(await step(b.id, 'evidence')).toBe('WAITING_EVENT');
    expect(await store.list('humanTasks')).toHaveLength(0);
    const count = (await store.list('flowSignals')).length;
    await restarted.drain(ctx);
    expect(await store.list('flowSignals')).toHaveLength(count);
    expect(await store.list('paymentInstructions')).toHaveLength(2); // only the given fixture; tracker creates no instruction
  });

  it('refuses forged/manual signals, wrong contract and tenant bindings; concurrent starts collapse to one ID', async () => {
    const { engine, store } = await fixture();
    await expect(
      engine.startCommercialTracking(ctx, 'other-agreement', 'work-a'),
    ).rejects.toThrow('COMMERCIAL_TRACKING_BINDING_NOT_FOUND');
    await expect(
      engine.startCommercialTracking(ctx, 'agreement', 'foreign'),
    ).rejects.toThrow('COMMERCIAL_TRACKING_BINDING_NOT_FOUND');
    const [a, b] = await Promise.all([
      engine.startCommercialTracking(ctx, 'agreement', 'work-a'),
      engine.startCommercialTracking(
        { ...ctx, actorUserId: 'seller' },
        'agreement',
        'work-a',
      ),
    ]);
    expect(a.id).toBe(b.id);
    expect(await store.list('flowInstances')).toHaveLength(1);
    await expect(
      engine.signal(ctx, {
        flowId: a.id,
        eventType: 'ExecutionCertificateIssued',
        idempotencyKey: 'forged',
      }),
    ).rejects.toThrow('COMMERCIAL_TRACKING_MANUAL_SIGNAL_DENIED');
    expect(
      await engine.applyCommittedCommercialEvent(ctx, a.id, 'unrecorded-event'),
    ).toBe(false);
    await expect(
      engine.start(ctx, {
        flowDefinitionId: COMMERCIAL_COMMITMENT_FLOW_V2.id,
        flowVersion: 2,
        organizationId: 'spoof',
        transactionId: 'work-a',
        agreementId: 'agreement',
        idempotencyKey: 'forged',
      }),
    ).rejects.toThrow('COMMERCIAL_TRACKING_REQUIRES_VALIDATED_BINDING');
  });

  it('refuses failed validation, ineligible assessment, blocked release and wrong work item despite convincing request payloads', async () => {
    const { engine, relay, initial, emitted, step, add } = await fixture();
    const flow = await engine.startCommercialTracking(
      ctx,
      'agreement',
      'work-a',
    );
    await initial();
    await emitted('EvidencePackageVerified', 'EvidencePackage', 'evidence-b', {
      transactionId: 'work-a',
    });
    await relay.drain(ctx);
    expect(await step(flow.id, 'evidence')).toBe('WAITING_EVENT');
    await emitted('EvidencePackageVerified', 'EvidencePackage', 'evidence-a');
    await add('validationTests', 'failed', {
      workItemId: 'work-a',
      evidencePackageId: 'evidence-a',
      result: 'FAIL',
    });
    await emitted('ValidationTestRecorded', 'ValidationTest', 'failed');
    await relay.drain(ctx);
    expect(await step(flow.id, 'validation')).toBe('WAITING_EVENT');
    await emitted('ValidationTestRecorded', 'ValidationTest', 'test-a');
    await emitted(
      'CompletionCertificateIssued',
      'CompletionCertificate',
      'certificate-a',
    );
    await add('paymentEligibilities', 'not-eligible', {
      milestoneId: 'milestone',
      completionCertificateId: 'certificate-a',
      eligible: false,
    });
    await emitted(
      'PaymentEligibilityAssessed',
      'PaymentEligibility',
      'not-eligible',
      { eligible: true },
    );
    await relay.drain(ctx);
    expect(await step(flow.id, 'eligibility')).toBe('WAITING_EVENT');
    await emitted(
      'PaymentEligibilityAssessed',
      'PaymentEligibility',
      'eligibility-a',
    );
    await emitted('ReleaseRequestEvaluated', 'ReleaseRequest', 'release-b', {
      status: 'CONDITIONS_MET',
    });
    await emitted('ReleaseRequestEvaluated', 'ReleaseRequest', 'release-a', {
      status: 'BLOCKED',
    });
    await relay.drain(ctx);
    expect(await step(flow.id, 'release')).toBe('WAITING_EVENT');
    await emitted('ReleaseRequestEvaluated', 'ReleaseRequest', 'release-a', {
      status: 'CONDITIONS_MET',
    });
    await emitted('AuthorizationGranted', 'AuthorizationDecision', 'auth-b');
    await relay.drain(ctx);
    expect(await step(flow.id, 'enhanced-approval')).toBe('WAITING_EVENT');
  });
});
