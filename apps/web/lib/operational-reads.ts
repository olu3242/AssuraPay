import type { RequestContext, TrustPersistence } from '@assurapay/shared';
import { requireActiveWorkspace } from '@assurapay/shared';

type Row = {
  id: string;
  workspaceId: string;
  tenantId?: string;
  status?: string;
  state?: string;
  deliveryStatus?: string;
  nextAttemptAt?: string;
  paymentInstructionId?: string;
  matched?: boolean;
  amountMinor?: number;
  recordedAmountMinor?: number;
  providerReportedAmountMinor?: number;
  currency?: string;
};
export const OPERATION_READ_KEYS = [
  'flows:read',
  'executions:read',
  'flow-relay:read',
  'payment-instructions:read',
  'reconciliation-records:read',
] as const;
export type OperationalAlert = {
  code: string;
  severity: 'WARNING' | 'CRITICAL';
  count: number;
  action: string;
  href: string;
};
export type OperationalSnapshot = {
  checkedAt: string;
  coverage: Record<string, 'OBSERVED' | 'RESTRICTED'>;
  metrics: Record<string, number>;
  alerts: OperationalAlert[];
  providerConnectivity: 'NOT_PROBED';
  relay?: { worker: string; executionModel: string; continuousScheduling: string; lastDrainedAt?: string; attempts?: number; due?: boolean; deadLettered?: boolean };
};

/** Read-only counts from canonical records. Missing authority is never reported as zero. */
export async function readOperations(
  store: TrustPersistence,
  context: RequestContext,
  keys: ReadonlySet<string>,
): Promise<OperationalSnapshot> {
  requireActiveWorkspace(context);
  const snapshot: OperationalSnapshot = {
    checkedAt: new Date().toISOString(),
    coverage: {},
    metrics: {},
    alerts: [],
    providerConnectivity: 'NOT_PROBED',
  };
  const read = async (
    section: string,
    collection: string,
    permission: string,
  ): Promise<Row[] | undefined> => {
    const allowed = keys.has(permission);
    snapshot.coverage[section] = allowed ? 'OBSERVED' : 'RESTRICTED';
    if (!allowed) return undefined;
    return (await store.list<Row>(collection)).filter(
      (row) =>
        row.workspaceId === context.activeWorkspaceId &&
        (!row.tenantId || row.tenantId === context.tenantId),
    );
  };
  const alert = (
    code: string,
    count: number,
    action: string,
    href: string,
    severity: OperationalAlert['severity'] = 'WARNING',
  ) => {
    if (count) snapshot.alerts.push({ code, count, action, href, severity });
  };
  const flows = await read('flows', 'flowInstances', 'flows:read');
  if (flows) {
    snapshot.metrics.failedFlows = flows.filter(
      (row) => row.state === 'FAILED',
    ).length;
    snapshot.metrics.retryingFlows = flows.filter(
      (row) => row.state === 'RETRY_PENDING',
    ).length;
    alert(
      'WORKFLOW_FAILURE',
      snapshot.metrics.failedFlows,
      'Inspect the failed step and its audit before governed recovery.',
      '/execution-orchestration',
      'CRITICAL',
    );
    alert(
      'WORKFLOW_RETRY_PENDING',
      snapshot.metrics.retryingFlows,
      'Inspect retry backoff and dependency availability.',
      '/execution-orchestration',
    );
  }
  const events = await read(
    'providerEvents',
    'providerEvents',
    'executions:read',
  );
  if (events) {
    snapshot.metrics.providerEventsPending = events.filter(
      (row) => row.status === 'RECEIVED',
    ).length;
    snapshot.metrics.providerEventsDeadLettered = events.filter(
      (row) => row.status === 'DEAD_LETTERED',
    ).length;
    alert(
      'PROVIDER_EVENT_DEAD_LETTERED',
      snapshot.metrics.providerEventsDeadLettered,
      'Resolve provider availability and verify the original event before approved recovery.',
      '/operations',
      'CRITICAL',
    );
  }
  const notices = await read(
    'notifications',
    'notifications',
    'flow-relay:read',
  );
  if (notices) {
    snapshot.metrics.notificationsPending = notices.filter(
      (row) => row.status === 'PENDING',
    ).length;
    snapshot.metrics.notificationsFailed = notices.filter(
      (row) => row.status === 'FAILED',
    ).length;
    snapshot.metrics.notificationDeliveryExceptions = notices.filter((row) =>
      ['BOUNCED', 'COMPLAINED', 'FAILED'].includes(row.deliveryStatus ?? ''),
    ).length;
    alert(
      'NOTIFICATION_SEND_FAILED',
      snapshot.metrics.notificationsFailed,
      'Check transport configuration, verified recipients and scheduled retries.',
      '/operations',
    );
    alert(
      'NOTIFICATION_DELIVERY_EXCEPTION',
      snapshot.metrics.notificationDeliveryExceptions,
      'Review delivery evidence and recipient suppression.',
      '/operations',
    );
  }
  const instructions = await read(
    'payments',
    'paymentInstructions',
    'payment-instructions:read',
  );
  const reconciliation = await read(
    'reconciliation',
    'reconciliationRecords',
    'reconciliation-records:read',
  );
  if (instructions) {
    snapshot.metrics.failedPayments = instructions.filter(
      (row) => row.status === 'FAILED',
    ).length;
    snapshot.metrics.reversedPayments = instructions.filter(
      (row) => row.status === 'REVERSED',
    ).length;
    alert(
      'PAYMENT_FAILED',
      snapshot.metrics.failedPayments,
      'Verify the existing provider reference before retrying any instruction.',
      '/records/payment-instructions',
      'CRITICAL',
    );
  }
  if (reconciliation) {
    snapshot.metrics.reconciliationExceptions = reconciliation.filter(
      (row) =>
        !row.matched ||
        !Number.isSafeInteger(row.recordedAmountMinor) ||
        !Number.isSafeInteger(row.providerReportedAmountMinor) ||
        row.recordedAmountMinor !== row.providerReportedAmountMinor,
    ).length;
    alert(
      'RECONCILIATION_DIFFERENCE',
      snapshot.metrics.reconciliationExceptions,
      'Investigate provider evidence and preserve every financial journal entry.',
      '/records/reconciliation-records',
      'CRITICAL',
    );
  }
  if (instructions && reconciliation) {
    snapshot.metrics.settlementsAwaitingReconciliation = instructions.filter(
      (row) =>
        row.status === 'SETTLED' &&
        !reconciliation.some(
          (match) =>
            match.paymentInstructionId === row.id &&
            match.matched &&
            match.currency === row.currency &&
            match.recordedAmountMinor === row.amountMinor &&
            match.providerReportedAmountMinor === row.amountMinor,
        ),
    ).length;
    alert(
      'SETTLEMENT_RECONCILIATION_REQUIRED',
      snapshot.metrics.settlementsAwaitingReconciliation,
      'Retrieve provider settlement evidence and complete reconciliation.',
      '/records/reconciliation-records',
      'CRITICAL',
    );
  }
  return snapshot;
}
