import { flowOrchestration } from '../../../../../../lib/flow-app';
import { authorizedContextForRoute, errorResponse } from '../../../../../../lib/trust-app';

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    const body = await request.json();
    return Response.json(await flowOrchestration.signal(context, {
      flowId: params.id,
      eventType: body.eventType,
      idempotencyKey: body.idempotencyKey,
      payload: body.payload,
    }));
  } catch (error) {
    return errorResponse(error);
  }
}
