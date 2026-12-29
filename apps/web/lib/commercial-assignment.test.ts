import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import {
  COMMERCIAL_COMMITMENT_FLOW_V2,
  FlowRegistry,
  FlowOrchestrator,
} from '@assurapay/flow-orchestration';
import type { RequestContext } from '@assurapay/shared';
import { assignTrackedCommercialWorkItem } from './commercial-assignment';

const context: RequestContext = {
  actorUserId: 'buyer',
  sessionId: 'session',
  identityAssuranceLevel: 'IAL2_VERIFIED',
  tenantId: 'tenant-a',
  activeWorkspaceId: 'ws-a',
  memberships: ['ws-a'],
  correlationId: 'buyer-assignment',
};
const input = {
  executionWorkspaceId: 'execution',
  deliverableId: 'delivery',
  title: 'Deliver equipment',
  assigneeId: 'seller',
};
async function fixture() {
  const store = new InMemoryTrustStore();
  const registry = new FlowRegistry();
  registry.register(COMMERCIAL_COMMITMENT_FLOW_V2);
  const add = (name: string, data: Record<string, unknown>) =>
    store.append(name, { workspaceId: 'ws-a', ...data });
  await add('agreements', { id: 'contract' });
  await add('performanceBlueprints', {
    id: 'blueprint',
    contractId: 'contract',
    status: 'ACTIVE',
  });
  await add('blueprintMilestones', {
    id: 'milestone',
    blueprintId: 'blueprint',
    deliverableIds: ['delivery'],
    status: 'SCHEDULED',
  });
  await add('deliverables', {
    id: 'delivery',
    blueprintId: 'blueprint',
    status: 'CONFIRMED',
  });
  await add('executionWorkspaces', {
    id: 'execution',
    blueprintId: 'blueprint',
    milestoneId: 'milestone',
    status: 'ACTIVE',
  });
  await add('workItems', {
    id: 'existing-legacy-work',
    executionWorkspaceId: 'execution',
    deliverableId: 'delivery',
  });
  return { store, registry };
}
describe('automatic commercial work tracking', () => {
  it('creates the durable work item and bound tracker from an authorized assignment; does not backfill legacy work', async () => {
    const { store, registry } = await fixture();
    const item = await assignTrackedCommercialWorkItem(
      store,
      registry,
      context,
      input,
    );
    const tracker = await new FlowOrchestrator(store, registry).get(
      context,
      item.trackingId,
    );
    expect(tracker).toMatchObject({
      agreementId: 'contract',
      transactionId: item.id,
      flowVersion: 2,
      workspaceId: 'ws-a',
    });
    expect(await store.list('workItems')).toHaveLength(2);
    expect(await store.list('flowInstances')).toHaveLength(1);
    expect(await store.list('paymentInstructions')).toHaveLength(0);
    expect(await store.list('authorizationDecisions')).toHaveLength(0);
  });
  it('denies malformed, injected or unrelated scope and leaves the existing records unchanged', async () => {
    const { store, registry } = await fixture();
    await expect(
      assignTrackedCommercialWorkItem(store, registry, context, {
        ...input,
        workspaceId: 'ws-b',
      }),
    ).rejects.toThrow('WORK_ITEM_INPUT_INVALID');
    await expect(
      assignTrackedCommercialWorkItem(store, registry, context, {
        ...input,
        deliverableId: 'another',
      }),
    ).rejects.toThrow('WORK_ITEM_COMMERCIAL_BINDING_INVALID');
    await expect(
      assignTrackedCommercialWorkItem(
        store,
        registry,
        { ...context, activeWorkspaceId: 'ws-b', memberships: ['ws-b'] },
        input,
      ),
    ).rejects.toThrow('WORK_ITEM_COMMERCIAL_BINDING_INVALID');
    expect(await store.list('workItems')).toHaveLength(1);
    expect(await store.list('flowInstances')).toHaveLength(0);
  });
  it('rolls back assignment and event when tracker creation cannot succeed', async () => {
    const { store } = await fixture();
    await expect(
      assignTrackedCommercialWorkItem(
        store,
        new FlowRegistry(),
        context,
        input,
      ),
    ).rejects.toThrow('FLOW_DEFINITION_NOT_FOUND');
    expect(await store.list('workItems')).toHaveLength(1);
    expect(await store.list('outboxEvents')).toHaveLength(0);
  });
});
