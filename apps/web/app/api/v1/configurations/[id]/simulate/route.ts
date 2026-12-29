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
