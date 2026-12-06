import { flowOrchestration } from '../../../../../../lib/flow-app';
import { authorizedContextForRoute, errorResponse } from '../../../../../../lib/trust-app';

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    const body = await request.json();
    if (body.decision !== 'APPROVE' && body.decision !== 'REJECT') throw new Error('FLOW_TASK_DECISION_INVALID');
    return Response.json(await flowOrchestration.decide(context, params.id, body.decision));
  } catch (error) {
    return errorResponse(error);
  }
}
