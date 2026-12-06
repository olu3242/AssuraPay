import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../../../lib/trust-app';
import { configurations } from '../../../../../../lib/configuration-app';
export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(
      await configurations.transition(context, params.id, 'SUPERSEDED'),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
