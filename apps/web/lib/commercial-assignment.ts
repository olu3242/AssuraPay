import {
  ExecutionOrchestrationEngine,
  type WorkItem,
} from '@assurapay/execution-orchestration';
import {
  FlowOrchestrator,
  type FlowRegistry,
  scopedTrackingRows,
} from '@assurapay/flow-orchestration';
import {
  requireActiveWorkspace,
  type RequestContext,
  type TrustPersistence,
} from '@assurapay/shared';

type Assignment = Pick<
  WorkItem,
  'executionWorkspaceId' | 'deliverableId' | 'title' | 'assigneeId'
>;

export function parseCommercialAssignment(input: unknown): Assignment {
  const keys = [
    'executionWorkspaceId',
    'deliverableId',
    'title',
    'assigneeId',
  ] as const;
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length !== keys.length ||
    keys.some(
      (key) =>
        !Object.hasOwn(input, key) ||
        typeof (input as Record<string, unknown>)[key] !== 'string' ||
        !(input as Record<string, string>)[key].trim() ||
        (input as Record<string, string>)[key].length >
          (key === 'title' ? 240 : 128),
    )
  )
    throw new Error('WORK_ITEM_INPUT_INVALID');
  const value = input as Assignment;
  return {
    executionWorkspaceId: value.executionWorkspaceId,
    deliverableId: value.deliverableId,
    title: value.title.trim(),
    assigneeId: value.assigneeId,
  };
}

async function resolveAssignmentAgreement(
  store: TrustPersistence,
  context: RequestContext,
  input: Assignment,
) {
  const rows = scopedTrackingRows(store, context);
  const execution = (await rows('executionWorkspaces')).find(
    (row) => row.id === input.executionWorkspaceId,
  );
  const milestone = (await rows('blueprintMilestones')).find(
    (row) => row.id === execution?.milestoneId,
  );
  const blueprint = (await rows('performanceBlueprints')).find(
    (row) => row.id === execution?.blueprintId,
  );
  const deliverable = (await rows('deliverables')).find(
    (row) => row.id === input.deliverableId,
  );
  const agreement = (await rows('agreements')).find(
    (row) => row.id === blueprint?.contractId,
  );
  if (
    !execution ||
    execution.status !== 'ACTIVE' ||
    !milestone ||
    milestone.status !== 'SCHEDULED' ||
    !blueprint ||
    blueprint.status !== 'ACTIVE' ||
    milestone.blueprintId !== blueprint.id ||
    !deliverable ||
    deliverable.status !== 'CONFIRMED' ||
    deliverable.blueprintId !== blueprint.id ||
    !Array.isArray(milestone.deliverableIds) ||
    !milestone.deliverableIds.includes(deliverable.id) ||
    !agreement
  )
    throw new Error('WORK_ITEM_COMMERCIAL_BINDING_INVALID');
  return agreement.id;
}

/**
 * A new commercial assignment and its read-only V2 tracker are one durable operation.
 * The existing work-items:create route authorizes the assignment, not financial execution.
 * No old assignments are scanned or changed, and the client cannot name a different agreement.
 */
export async function assignTrackedCommercialWorkItem(
  store: TrustPersistence,
  registry: FlowRegistry,
  context: RequestContext,
  body: unknown,
): Promise<WorkItem & { trackingId: string }> {
  requireActiveWorkspace(context);
  const input = parseCommercialAssignment(body);
  const agreementId = await resolveAssignmentAgreement(store, context, input);
  return store.transaction(async (tx) => {
    if ((await resolveAssignmentAgreement(tx, context, input)) !== agreementId)
      throw new Error('WORK_ITEM_COMMERCIAL_BINDING_INVALID');
    const item = await new ExecutionOrchestrationEngine(tx).assignWorkItem(
      context,
      input,
    );
    const tracking = await new FlowOrchestrator(
      tx,
      registry,
    ).startCommercialTracking(context, agreementId, item.id);
    return { ...item, trackingId: tracking.id };
  });
}
