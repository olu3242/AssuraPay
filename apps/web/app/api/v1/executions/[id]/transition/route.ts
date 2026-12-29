import {
  governance,
  authorizedContextForRoute,
  errorResponse,
} from '../../../../../../lib/trust-app';
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    const body = await request.json();
    return Response.json(
      await governance.executions.transition(
        context,
        params.id,
        body.toState,
        body.reason,
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
