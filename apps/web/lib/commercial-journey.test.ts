import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@assurapay/shared';
import { COMMERCIAL_COMMITMENT_FLOW_V1 } from '@assurapay/flow-orchestration';
import {
  RECORD_TYPES,
  recordPermissionKeys,
  type CollectionReader,
} from './record-reads';
import { readCommercialJourney } from './commercial-journey';
import {
  JOURNEY_STAGES,
  journeyReferenceOptions,
} from './commercial-journey-stages';
import { requirementForRoute } from './route-permissions';
import { LIFECYCLE_ACTIONS } from './lifecycle-actions';

const context: RequestContext = {
  actorUserId: 'qa-reader',
  sessionId: 'qa-session',
  identityAssuranceLevel: 'IAL2_VERIFIED',
  activeWorkspaceId: 'qa-workspace',
  tenantId: 'qa-tenant',
  memberships: ['qa-workspace'],
  correlationId: 'qa-journey',
};
const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  workspaceId: context.activeWorkspaceId,
  tenantId: context.tenantId,
  ...extra,
});
const all = new Set([...recordPermissionKeys(), 'executions:read']);

function fixture() {
  const collections: Record<string, Record<string, unknown>[]> = {};
  // One complete canonical graph, a second graph in the same workspace and a foreign workspace.
  for (const definition of RECORD_TYPES) {
    collections[definition.collection] = ['a', 'b', 'foreign'].map((suffix) =>
      row(`${definition.id}-${suffix}`, {
        ...Object.fromEntries(
          definition.parents.map((parent) => [
            parent.field,
            `${parent.type}-${suffix}`,
          ]),
        ),
        status: suffix === 'a' ? 'RECORDED' : 'OTHER',
        ...(suffix === 'foreign' ? { workspaceId: 'different-workspace' } : {}),
      }),
    );
  }
  collections.flowInstances = [
    row('flow-a', {
      agreementId: 'contracts-a',
      flowDefinitionId: COMMERCIAL_COMMITMENT_FLOW_V1.id,
      flowVersion: 1,
      state: 'WAITING',
    }),
    row('flow-b', {
      agreementId: 'contracts-b',
      flowDefinitionId: COMMERCIAL_COMMITMENT_FLOW_V1.id,
      flowVersion: 1,
      state: 'COMPLETED',
    }),
    row('flow-foreign', {
      workspaceId: 'other',
      agreementId: 'contracts-a',
      flowDefinitionId: COMMERCIAL_COMMITMENT_FLOW_V1.id,
      flowVersion: 1,
    }),
  ];
  collections.flowStepInstances = [
    row('step-a', {
      flowInstanceId: 'flow-a',
      stepDefinitionId: 'evidence',
      state: 'WAITING',
    }),
    row('step-b', {
      flowInstanceId: 'flow-b',
      stepDefinitionId: 'evidence',
      state: 'COMPLETED',
    }),
    row('step-foreign', {
      workspaceId: 'other',
      flowInstanceId: 'flow-a',
      stepDefinitionId: 'payment',
      state: 'COMPLETED',
    }),
  ];
  const spy = vi.fn(
    async (collection: string) => collections[collection] ?? [],
  );
  return { collections, spy, read: spy as CollectionReader };
}

describe('commercial journey is a permission-scoped projection of the existing workflow', () => {
  it('covers each canonical record type exactly once and requires the contract read key', () => {
    expect(JOURNEY_STAGES.flatMap((stage) => [...stage.types]).sort()).toEqual(
      RECORD_TYPES.map((definition) => definition.id).sort(),
    );
    expect(
      requirementForRoute('/api/v1/contracts/contract-a/journey', 'GET'),
    ).toEqual({ access: 'permission', permissionKey: 'contracts:read' });
  });
  it('traces all 17 record types for one selected contract, including disputes, settlement and real automation steps', async () => {
    const { read } = fixture();
    const result = await readCommercialJourney(
      context,
      'contracts-a',
      all,
      read,
    );
    expect(result?.types).toHaveLength(17);
    for (const entry of result!.types) {
      expect(entry.coverage).toBe('visible');
      expect(entry.records?.map((record) => record.id)).toEqual([
        `${entry.type}-a`,
      ]);
    }
    expect(result?.automation).toEqual({
      coverage: 'visible',
      truncated: false,
      flows: [
        {
          id: 'flow-a',
          state: 'WAITING',
          steps: [{ title: 'Evidence verified', state: 'WAITING' }],
        },
      ],
    });
  });
  it('carries only linked reference options into explicit actions and filters actions by real permission keys', async () => {
    const { read } = fixture();
    const draft = LIFECYCLE_ACTIONS.find((action) => action.id === 'draft')!;
    const draftGate = requirementForRoute(draft.path, 'POST');
    if (draftGate.access !== 'permission')
      throw new Error('EXPECTED_DRAFT_GATE');
    const result = (await readCommercialJourney(
      context,
      'contracts-a',
      new Set([...all, draftGate.permissionKey]),
      read,
    ))!;
    expect(result.availableActions).toContain('draft');
    expect(result.availableActions).not.toContain('certify');
    expect(journeyReferenceOptions(result, draft, 'contractId')).toEqual([
      { id: 'contracts-a', label: 'contracts-a', status: 'RECORDED' },
    ]);
    expect(journeyReferenceOptions(result, draft, 'templateVersionId')).toEqual(
      [],
    );
    const release = LIFECYCLE_ACTIONS.find(
      (action) => action.path === '/api/v1/release-requests/[id]/evaluate',
    )!;
    expect(
      journeyReferenceOptions(result, release, 'id').map((record) => record.id),
    ).toEqual(['release-requests-a']);
  });
  it('never reads restricted collections or exposes their IDs, counts, status or existence', async () => {
    const { read, spy } = fixture();
    const result = await readCommercialJourney(
      context,
      'contracts-a',
      new Set(['contracts:read', 'milestones:read']),
      read,
    );
    expect(spy.mock.calls.map(([name]) => name)).toEqual([
      'agreements',
      'blueprintMilestones',
    ]);
    expect(
      result?.types.find((type) => type.type === 'performance-blueprints'),
    ).toEqual({
      type: 'performance-blueprints',
      title: 'Performance blueprint',
      coverage: 'restricted',
    });
    expect(
      result?.types.find((type) => type.type === 'milestones'),
    ).toMatchObject({ coverage: 'partial', records: [] });
    expect(result?.automation).toEqual({ coverage: 'restricted' });
    expect(JSON.stringify(result)).not.toContain('flow-a');
  });
  it('rejects absent and foreign commitments identically, and does not read anything for a caller without contract authority', async () => {
    const { read, spy } = fixture();
    expect(
      await readCommercialJourney(context, 'contracts-a', new Set(), read),
    ).toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
    expect(
      await readCommercialJourney(context, 'contracts-foreign', all, read),
    ).toBeUndefined();
    expect(
      await readCommercialJourney(context, 'not-present', all, read),
    ).toBeUndefined();
  });
  it('rejects contradictory cross-contract links and explicit cross-tenant rows', async () => {
    const { read, collections } = fixture();
    collections.releaseRequests.push(
      row('contradictory', {
        milestoneId: 'milestones-a',
        invoiceId: 'invoices-b',
      }),
    );
    collections.completionCertificates.push(
      row('cross-tenant', {
        milestoneId: 'milestones-a',
        tenantId: 'other-tenant',
      }),
    );
    const result = await readCommercialJourney(
      context,
      'contracts-a',
      all,
      read,
    );
    expect(JSON.stringify(result)).not.toMatch(/contradictory|cross-tenant/);
  });
  it('retains complete join IDs even when presentation is limited, with no invented success or payment state', async () => {
    const { read, collections } = fixture();
    for (let n = 0; n < 26; n++)
      collections.blueprintMilestones.push(
        row(`extra-${n}`, { blueprintId: 'performance-blueprints-a' }),
      );
    collections.paymentEligibilities.push(
      row('explicitly-ineligible', {
        milestoneId: 'extra-25',
        eligible: false,
      }),
    );
    const result = await readCommercialJourney(
      context,
      'contracts-a',
      all,
      read,
    );
    expect(
      result?.types.find((type) => type.type === 'milestones'),
    ).toMatchObject({ truncated: true });
    expect(
      result?.types.find((type) => type.type === 'payment-eligibility')
        ?.records,
    ).toContainEqual({
      id: 'explicitly-ineligible',
      label: 'explicitly-ineligible',
      status: 'NOT_ELIGIBLE',
    });
  });
});
