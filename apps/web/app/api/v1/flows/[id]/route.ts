import { getFlowSnapshot } from '../../../../../lib/flow-operations';
import { authorizedContextForRoute, errorResponse } from '../../../../../lib/trust-app';

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(await getFlowSnapshot(context, params.id));
  } catch (error) {
    return errorResponse(error);
  }
}
