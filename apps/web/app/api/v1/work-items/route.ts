import {
  authorizedContextForRoute,
  errorResponse,
} from '../../../../lib/trust-app';
import { trustStore } from '../../../../lib/persistence';
import { flowRegistry } from '../../../../lib/flow-app';
import { assignTrackedCommercialWorkItem } from '../../../../lib/commercial-assignment';

export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    const item = await assignTrackedCommercialWorkItem(
      trustStore,
      flowRegistry,
      context,
      await request.json(),
    );
    return Response.json(item, {
      status: 201,
      headers: { 'cache-control': 'private, no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
