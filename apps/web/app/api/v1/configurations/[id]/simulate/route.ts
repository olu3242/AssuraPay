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
    const version = await configurations.transition(
      context,
      params.id,
      'SIMULATED',
    );
    return Response.json({
      ...version,
      simulation: configurations.simulate(version),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
