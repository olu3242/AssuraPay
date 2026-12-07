import {
  authorizedContextForRoute,
  errorResponse,
  trust,
  trustStore,
  workspaceScoped,
} from '../../../../lib/trust-app';
import {
  readOperations,
  OPERATION_READ_KEYS,
} from '../../../../lib/operational-reads';
import { operationalCorrelation } from '../../../../lib/operational-telemetry';
import { getFlowRelayQueue, getFlowRelayWorker } from '../../../../lib/flow-app';
import { relayObservation } from '../../../../lib/relay-observation';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const correlationId = operationalCorrelation(
    request.headers.get('x-correlation-id'),
  );
  try {
    const context = await authorizedContextForRoute(request);
    // Evaluate without a record scope: a grant on one record cannot disclose workspace totals.
    const decisions = await Promise.all(
      OPERATION_READ_KEYS.map((key) =>
        trust.permissions.evaluate(context, key),
      ),
    );
    const keys = new Set(
      decisions
        .filter((decision) => decision.allowed)
        .map((decision) => decision.permissionKey),
    );
    const snapshot = await readOperations(trustStore, context, keys);
    const scope = workspaceScoped(context);
    const queue = await getFlowRelayQueue();
    const state = await queue?.forWorkspace(scope.tenantId, scope.activeWorkspaceId);
    snapshot.relay = { ...relayObservation(await getFlowRelayWorker(), process.env), ...(state ? { lastDrainedAt: state.lastDrainedAt, attempts: state.attempts, due: state.due, deadLettered: state.deadLettered } : {}) };
    if (state?.deadLettered) snapshot.alerts.push({ code: 'WORKSPACE_RELAY_DEAD_LETTERED', count: 1, severity: 'CRITICAL', action: 'Inspect the causal failure before an approved queue recovery.', href: '/execution-orchestration' });
    return Response.json(
      { ...snapshot, correlationId },
      {
        headers: {
          'Cache-Control': 'no-store',
          'x-correlation-id': correlationId,
        },
      },
    );
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('x-correlation-id', correlationId);
    return response;
  }
}
