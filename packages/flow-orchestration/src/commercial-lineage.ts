import { createHash } from 'node:crypto';
import type {
  OutboxEvent,
  RequestContext,
  TrustPersistence,
} from '@assurapay/shared';
import type { FlowDefinition, FlowInstance } from './index';
import { COMMERCIAL_COMMITMENT_FLOW_V1 } from './canonical-chain';

/** V2 tracks one actual work item. Approval is the financial engine's event, not a
 * second human task or an assurance-threshold skip. All steps are observations. */
export const COMMERCIAL_COMMITMENT_FLOW_V2: FlowDefinition = {
  ...COMMERCIAL_COMMITMENT_FLOW_V1,
  version: 2,
  name: 'Commercial work-item tracking',
  description:
    'Observes committed commercial engine transitions along one verified work-item lineage.',
  steps: COMMERCIAL_COMMITMENT_FLOW_V1.steps.map((step) =>
    step.id === 'enhanced-approval'
      ? {
          id: step.id,
          title: 'Financial authorization granted',
          dependencies: step.dependencies,
          waitForEvent: 'AuthorizationGranted',
        }
      : { ...step },
  ),
};
export const COMMERCIAL_TRACKING_EVENTS = new Set(
  COMMERCIAL_COMMITMENT_FLOW_V2.steps.flatMap((step) =>
    step.waitForEvent ? [step.waitForEvent] : [],
  ),
);
export const isCommercialTracking = (
  flow: Pick<FlowInstance, 'flowDefinitionId' | 'flowVersion'>,
) =>
  flow.flowDefinitionId === COMMERCIAL_COMMITMENT_FLOW_V2.id &&
  flow.flowVersion === 2;

/** A synthetic UUID-shaped identifier derived only from authenticated scope and the real work item.
 * Stable across retries and users; the durable primary key also excludes concurrent duplicates. */
export const trackingKey = (context: RequestContext, workItemId: string) =>
  'commercial-track-v2:' +
  createHash('sha256')
    .update(
      JSON.stringify([context.tenantId, context.activeWorkspaceId, workItemId]),
    )
    .digest('hex');
export function trackingId(key: string) {
  const hash = createHash('sha256').update(key).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

type Row = { id: string; workspaceId?: string; tenantId?: string } & Record<
  string,
  unknown
>;
type CollectionReader = Pick<TrustPersistence, 'list'>;
type ScopedRows = (name: string) => Promise<Row[]>;
export function scopedTrackingRows(
  store: CollectionReader,
  context: RequestContext,
): ScopedRows {
  const scope = context.activeWorkspaceId;
  const cache = new Map<string, Promise<Row[]>>();
  return (name) => {
    if (!cache.has(name))
      cache.set(
        name,
        store
          .list<Row>(name)
          .then((rows) =>
            rows.filter(
              (row) =>
                Boolean(scope) &&
                row.workspaceId === scope &&
                (row.tenantId === undefined ||
                  row.tenantId === context.tenantId),
            ),
          ),
      );
    return cache.get(name)!;
  };
}
const byId = async (rows: ScopedRows, collection: string, id: unknown) =>
  typeof id === 'string' && id.length
    ? (await rows(collection)).find((row) => row.id === id)
    : undefined;

export async function workItemLineage(
  rows: ScopedRows,
  agreementId: string,
  workItemId: string,
) {
  const work = await byId(rows, 'workItems', workItemId);
  const execution = await byId(
    rows,
    'executionWorkspaces',
    work?.executionWorkspaceId,
  );
  const milestone = await byId(
    rows,
    'blueprintMilestones',
    execution?.milestoneId,
  );
  const blueprint = await byId(
    rows,
    'performanceBlueprints',
    milestone?.blueprintId,
  );
  const agreement = await byId(rows, 'agreements', agreementId);
  if (
    !work ||
    !execution ||
    !milestone ||
    !blueprint ||
    !agreement ||
    execution.blueprintId !== blueprint.id ||
    blueprint.contractId !== agreement.id
  )
    return undefined;
  return { work, execution, milestone, blueprint, agreement };
}

/** The client-supplied request correlation and transaction payload are deliberately ignored.
 * Match the authoritative aggregate type, ID, scope and actual foreign-key chain. Financial
 * stages additionally bind to observed predecessor IDs so sibling releases cannot be spliced. */
export async function matchesCommercialEvent(
  rows: ScopedRows,
  flow: FlowInstance,
  event: OutboxEvent,
): Promise<boolean> {
  if (
    !isCommercialTracking(flow) ||
    !flow.agreementId ||
    event.workspaceId !== flow.workspaceId ||
    !COMMERCIAL_TRACKING_EVENTS.has(event.eventType)
  )
    return false;
  const lineage = await workItemLineage(
    rows,
    flow.agreementId,
    flow.transactionId,
  );
  if (!lineage) return false;
  const { work, execution, milestone, blueprint, agreement } = lineage;
  const prior = async (type: string) => {
    const signal = (await rows('flowSignals')).find(
      (row) =>
        row.flowInstanceId === flow.id &&
        row.eventType === type &&
        typeof row.idempotencyKey === 'string' &&
        row.idempotencyKey.startsWith(`committed-v2:${flow.id}:`),
    );
    return (signal?.payload as { aggregateId?: unknown } | undefined)
      ?.aggregateId;
  };
  const record = (collection: string, aggregateType: string) =>
    event.aggregateType === aggregateType
      ? byId(rows, collection, event.aggregateId)
      : Promise.resolve(undefined);
  switch (event.eventType) {
    case 'ExecutionCertificateIssued': {
      const cert = await record(
        'agreementExecutionCertificates',
        'ExecutionCertificate',
      );
      const signature = await byId(rows, 'signaturePackages', cert?.packageId);
      // The authoring document ID is NOT the registered executed contract-version ID.
      // The latter is independently assigned by ContractVersionEngine.registerExecuted.
      const version = await byId(
        rows,
        'contractVersionsV2',
        blueprint.contractVersionId,
      );
      const authoringDocument = await byId(
        rows,
        'documentVersions',
        signature?.documentVersionId,
      );
      return (
        !!cert &&
        cert.status === 'VALID' &&
        cert.contractId === agreement.id &&
        signature?.contractId === agreement.id &&
        signature.status === 'COMPLETED' &&
        typeof cert.documentHash === 'string' &&
        /^[a-f0-9]{64}$/.test(cert.documentHash) &&
        cert.documentHash === signature.documentHash &&
        authoringDocument?.contractId === agreement.id &&
        ['APPROVED', 'EXECUTED'].includes(String(authoringDocument.status)) &&
        authoringDocument.contentHash === cert.documentHash &&
        (version
          ? version.contractId === agreement.id &&
            version.executionCertificateId === cert.id &&
            version.documentHash === cert.documentHash &&
            version.status === 'ACTIVE'
          : blueprint.contractVersionId === authoringDocument.id)
      );
    }
    case 'AgreementIntelligencePublished': {
      const intel = await record(
        'agreementIntelligenceVersions',
        'AgreementIntelligenceVersion',
      );
      return (
        !!intel &&
        intel.id === blueprint.agreementIntelligenceVersionId &&
        intel.contractId === agreement.id &&
        intel.contractVersionId === blueprint.contractVersionId &&
        intel.status === 'PUBLISHED'
      );
    }
    case 'PerformanceBlueprintActivated':
      return (
        event.aggregateType === 'PerformanceBlueprint' &&
        event.aggregateId === blueprint.id &&
        blueprint.status === 'ACTIVE'
      );
    case 'DefinitionOfDonePublished': {
      const dod = await record('dodPackages', 'DodPackage');
      return (
        !!dod && dod.milestoneId === milestone.id && dod.status === 'PUBLISHED'
      );
    }
    case 'ExecutionWorkspaceActivated':
      return (
        event.aggregateType === 'ExecutionWorkspace' &&
        event.aggregateId === execution.id &&
        ['ACTIVE', 'SUBMITTED'].includes(String(execution.status))
      );
    case 'EvidencePackageVerified': {
      const evidence = await record('evidencePackages', 'EvidencePackage');
      return (
        !!evidence &&
        evidence.workItemId === work.id &&
        evidence.deliverableId === work.deliverableId &&
        evidence.status === 'VERIFIED'
      );
    }
    case 'ValidationTestRecorded': {
      const test = await record('validationTests', 'ValidationTest');
      const evidence = await byId(
        rows,
        'evidencePackages',
        test?.evidencePackageId,
      );
      return (
        !!test &&
        test.workItemId === work.id &&
        test.result === 'PASS' &&
        evidence?.status === 'VERIFIED' &&
        evidence.workItemId === work.id &&
        evidence.deliverableId === work.deliverableId
      );
    }
    case 'CompletionCertificateIssued': {
      const cert = await record(
        'completionCertificates',
        'CompletionCertificate',
      );
      const acceptance = await byId(
        rows,
        'acceptanceDecisions',
        cert?.acceptanceDecisionId,
      );
      return (
        !!cert &&
        cert.workItemId === work.id &&
        cert.milestoneId === milestone.id &&
        cert.status === 'CERTIFIED' &&
        acceptance?.workItemId === work.id &&
        acceptance.status === 'ACTIVE' &&
        ['FULL', 'PARTIAL'].includes(String(acceptance.decision))
      );
    }
    case 'PaymentEligibilityAssessed': {
      const eligibility = await record(
        'paymentEligibilities',
        'PaymentEligibility',
      );
      return (
        !!eligibility &&
        eligibility.milestoneId === milestone.id &&
        eligibility.eligible === true &&
        typeof eligibility.completionCertificateId === 'string' &&
        eligibility.completionCertificateId ===
          (await prior('CompletionCertificateIssued'))
      );
    }
    case 'ReleaseRequestEvaluated': {
      const release = await record('releaseRequests', 'ReleaseRequest');
      const entitlement = await byId(
        rows,
        'financialEntitlements',
        release?.financialEntitlementId,
      );
      const invoice = await byId(rows, 'invoices', release?.invoiceId);
      return (
        !!release &&
        release.milestoneId === milestone.id &&
        release.status === 'CONDITIONS_MET' &&
        event.payload.status === 'CONDITIONS_MET' &&
        entitlement?.milestoneId === milestone.id &&
        entitlement.status === 'CONFIRMED' &&
        typeof entitlement.paymentEligibilityId === 'string' &&
        entitlement.paymentEligibilityId ===
          (await prior('PaymentEligibilityAssessed')) &&
        invoice?.financialEntitlementId === entitlement.id &&
        invoice.status === 'APPROVED'
      );
    }
    case 'AuthorizationGranted': {
      const auth = await record(
        'authorizationDecisions',
        'AuthorizationDecision',
      );
      return (
        !!auth &&
        auth.status === 'AUTHORIZED' &&
        typeof auth.releaseRequestId === 'string' &&
        auth.releaseRequestId === (await prior('ReleaseRequestEvaluated'))
      );
    }
    case 'PaymentInstructionSubmitted': {
      const instruction = await record(
        'paymentInstructions',
        'PaymentInstruction',
      );
      const auth = await byId(
        rows,
        'authorizationDecisions',
        await prior('AuthorizationGranted'),
      );
      return (
        !!instruction &&
        ['SUBMITTED', 'SETTLED'].includes(String(instruction.status)) &&
        auth?.status === 'AUTHORIZED' &&
        typeof instruction.releaseRequestId === 'string' &&
        instruction.releaseRequestId === auth.releaseRequestId
      );
    }
    case 'ReconciliationRecorded': {
      const reconciliation = await record(
        'reconciliationRecords',
        'ReconciliationRecord',
      );
      const instruction = await byId(
        rows,
        'paymentInstructions',
        reconciliation?.paymentInstructionId,
      );
      return (
        !!reconciliation &&
        reconciliation.matched === true &&
        instruction?.status === 'SETTLED' &&
        instruction.id === (await prior('PaymentInstructionSubmitted'))
      );
    }
    case 'FinalSettlementAccountClosed': {
      const account = await record(
        'finalSettlementAccounts',
        'FinalSettlementAccount',
      );
      return (
        !!account &&
        account.milestoneId === milestone.id &&
        account.status === 'CLOSED' &&
        account.outstandingAmountMinor === 0
      );
    }
    default:
      return false;
  }
}
