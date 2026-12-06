import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../../../lib/trust-app';
import { configurations } from '../../../../../../lib/configuration-app';
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(
      await configurations.transition(context, params.id, 'SUPERSEDED'),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
