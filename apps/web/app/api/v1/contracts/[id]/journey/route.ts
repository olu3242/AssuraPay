import {
  authorizedContextForRoute,
  errorResponse,
  trust,
} from '../../../../../../lib/trust-app';
import { readCommercialJourney } from '../../../../../../lib/commercial-journey';

/** Same identity assertion and workspace boundary as the contract record endpoint. */
export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const context = await authorizedContextForRoute(request);
    const { id } = await props.params;
    const journey = await readCommercialJourney(
      context,
      id,
      new Set(await trust.permissions.effectiveKeys(context)),
    );
    return Response.json(journey ?? { error: 'RECORD_NOT_FOUND' }, {
      status: journey ? 200 : 404,
      headers: { 'cache-control': 'private, no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
