import {
  governance,
  authorizedContextForRoute,
  errorResponse,
} from '../../../../../../lib/trust-app';
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(
      await governance.paymentTriggers.evaluate(context, params.id),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
