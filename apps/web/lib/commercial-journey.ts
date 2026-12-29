import type { RequestContext } from '@assurapay/shared';
import {
  COMMERCIAL_COMMITMENT_FLOW_V1,
  COMMERCIAL_COMMITMENT_FLOW_V2,
} from '@assurapay/flow-orchestration';
import { mayStartCommercialTracking } from './commercial-tracking-access';
import {
  RECORD_TYPES,
  labelOf,
  type CollectionReader,
  type RecordTypeId,
} from './record-reads';
import { trustStore, workspaceScoped } from './trust-app';
import { LIFECYCLE_ACTIONS } from './lifecycle-actions';
import { requirementForRoute } from './route-permissions';

type Row = { id: string; workspaceId?: string; tenantId?: string } & Record<
  string,
  unknown
>;
type JourneyRecord = { id: string; label: string; status?: string };
export type JourneyType = {
  type: RecordTypeId;
  title: string;
  coverage: 'restricted' | 'partial' | 'visible';
  records?: JourneyRecord[];
  truncated?: boolean;
};
export type CommercialJourney = {
  contract: JourneyRecord;
  availableActions: string[];
  types: JourneyType[];
  automation:
    | { coverage: 'restricted' }
    | {
        coverage: 'visible';
        flows: {
          id: string;
          workItemId?: string;
          state?: string;
          steps: { title: string; state?: string }[];
        }[];
        truncated: boolean;
        trackingCandidates?: { id: string; label: string }[];
      };
};

const LIMIT = 25;
const asText = (value: unknown) =>
  typeof value === 'string' ? value : undefined;
const summary = (row: Row): JourneyRecord => ({
  id: row.id,
  label: labelOf(row),
  status:
    asText(row.status) ??
    asText(row.state) ??
    (typeof row.eligible === 'boolean'
      ? row.eligible
        ? 'ELIGIBLE'
        : 'NOT_ELIGIBLE'
      : undefined),
});

/** Only traverse foreign-key links declared by the existing record surface. Never fetch a
 * collection whose read permission is absent. Missing authority is not evidence of missing work.
 * Other commitments, even in the same workspace, are never included. */
export async function readCommercialJourney(
  context: RequestContext,
  contractId: string,
  held: ReadonlySet<string>,
  read: CollectionReader = (collection) => trustStore.list(collection),
): Promise<CommercialJourney | undefined> {
  if (!held.has('contracts:read')) return undefined;
  const { activeWorkspaceId, tenantId } = workspaceScoped(context);
  const scoped = async (collection: string) =>
    (await read<Row>(collection)).filter(
      (row) =>
        row.workspaceId === activeWorkspaceId &&
        (row.tenantId === undefined || row.tenantId === tenantId),
    );
  const contract = (await scoped('agreements')).find(
    (row) => row.id === contractId,
  );
  if (!contract) return undefined;

  // The canonical declaration is topologically ordered; retain all reachable IDs for joins
  // even when presentation is truncated. No upstream traversal, which could join a sibling contract.
  const reachable = new Map<RecordTypeId, Set<string>>();
  const coverage = new Map<RecordTypeId, JourneyType['coverage']>();
  const types: JourneyType[] = [];
  for (const definition of RECORD_TYPES) {
    if (!held.has(definition.permissionKey)) {
      coverage.set(definition.id, 'restricted');
      types.push({
        type: definition.id,
        title: definition.title,
        coverage: 'restricted',
      });
      continue;
    }
    const partial = definition.parents.some(
      (parent) => coverage.get(parent.type) !== 'visible',
    );
    const rows =
      definition.id === 'contracts'
        ? [contract]
        : (await scoped(definition.collection)).filter((row) => {
            const references = definition.parents.filter(
              (parent) =>
                typeof row[parent.field] === 'string' &&
                row[parent.field] !== '',
            );
            // At least one authorized linked parent is required. Reject contradictory readable
            // parents rather than drawing a misleading connection across commitments.
            return (
              references.some((parent) =>
                reachable.get(parent.type)?.has(row[parent.field] as string),
              ) &&
              references.every(
                (parent) =>
                  !reachable.has(parent.type) ||
                  reachable.get(parent.type)?.has(row[parent.field] as string),
              )
            );
          });
    const access = partial ? 'partial' : 'visible';
    reachable.set(definition.id, new Set(rows.map((row) => row.id)));
    coverage.set(definition.id, access);
    types.push({
      type: definition.id,
      title: definition.title,
      coverage: access,
      records: rows.slice(0, LIMIT).map(summary),
      truncated: rows.length > LIMIT,
    });
  }

  // This is the exact same read permission used by GET /api/v1/flows and /flows/[id].
  // Do not infer step completion from a record's existence or start a flow during a read.
  let automation: CommercialJourney['automation'] = { coverage: 'restricted' };
  if (held.has('executions:read')) {
    const flows = (await scoped('flowInstances')).filter(
      (row) =>
        row.agreementId === contractId &&
        row.flowDefinitionId === COMMERCIAL_COMMITMENT_FLOW_V1.id &&
        [
          COMMERCIAL_COMMITMENT_FLOW_V1.version,
          COMMERCIAL_COMMITMENT_FLOW_V2.version,
        ].includes(Number(row.flowVersion)),
    );
    const steps = flows.length ? await scoped('flowStepInstances') : [];
    const trackingCandidates = mayStartCommercialTracking(held)
      ? (await scoped('workItems'))
          .filter(
            (row) =>
              reachable
                .get('execution-workspaces')
                ?.has(String(row.executionWorkspaceId)) &&
              !flows.some(
                (flow) =>
                  flow.flowVersion === 2 && flow.transactionId === row.id,
              ),
          )
          .slice(0, LIMIT)
          .map((row) => ({ id: row.id, label: labelOf(row) }))
      : undefined;
    automation = {
      ...(trackingCandidates ? { trackingCandidates } : {}),
      coverage: 'visible',
      truncated: flows.length > LIMIT,
      flows: flows.slice(0, LIMIT).map((flow) => ({
        id: flow.id,
        ...(flow.flowVersion === 2
          ? { workItemId: asText(flow.transactionId) }
          : {}),
        state: asText(flow.state),
        steps: (flow.flowVersion === 2
          ? COMMERCIAL_COMMITMENT_FLOW_V2
          : COMMERCIAL_COMMITMENT_FLOW_V1
        ).steps.flatMap((definition) => {
          const step = steps.find(
            (row) =>
              row.flowInstanceId === flow.id &&
              row.stepDefinitionId === definition.id,
          );
          return step
            ? [{ title: definition.title, state: asText(step.state) }]
            : [];
        }),
      })),
    };
  }
  const availableActions = LIFECYCLE_ACTIONS.filter((action) => {
    const requirement = requirementForRoute(action.path, 'POST');
    return (
      requirement.access === 'permission' &&
      held.has(requirement.permissionKey) &&
      !(requirement.segregatedFrom ?? []).some((key) => held.has(key))
    );
  }).map((action) => action.id);
  return { contract: summary(contract), types, automation, availableActions };
}
