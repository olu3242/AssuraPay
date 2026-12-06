import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../lib/trust-app';
import {
  RefundPolicyService,
  PaystackAdapter,
} from '@assurapay/settlement-execution';
export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(
      (await trustStore.list<{ workspaceId: string }>('refundRequests')).filter(
        (row) => row.workspaceId === context.activeWorkspaceId,
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    return Response.json(
      await new RefundPolicyService(
        trustStore,
        new PaystackAdapter(() => process.env),
      ).create(await authorizedContextForRoute(request), await request.json()),
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
