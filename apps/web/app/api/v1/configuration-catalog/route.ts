import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
} from '../../../../lib/trust-app';
import { RECORD_TYPES } from '../../../../lib/record-reads';
import { COMMERCIAL_COMMITMENT_FLOW_V1 } from '@assurapay/flow-orchestration';
export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json({
      alerts: (
        await trustStore.list<{
          id: string;
          workspaceId: string;
          flowId: string;
          stepId: string;
          role: string;
          status: string;
        }>('configurationAlerts')
      ).filter((row) => row.workspaceId === context.activeWorkspaceId),
      objects: RECORD_TYPES.map((row) => ({
        id: row.id,
        title: row.title,
        relationships: row.parents,
      })),
      workflowSteps: COMMERCIAL_COMMITMENT_FLOW_V1.steps.map((row) => ({
        id: row.id,
        title: row.title,
        dependencies: row.dependencies ?? [],
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
