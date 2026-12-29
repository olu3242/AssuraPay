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

import { flowOrchestration } from '../../../../../../lib/flow-app';
import { mayStartCommercialTracking } from '../../../../../../lib/commercial-tracking-access';

/** An explicit, idempotent operation; no existing commitment or payment is modified. */
export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const context = await authorizedContextForRoute(request);
    if (
      !mayStartCommercialTracking(
        new Set(await trust.permissions.effectiveKeys(context)),
      )
    )
      return Response.json(
        { error: 'PERMISSION_DENIED' },
        { status: 403, headers: { 'cache-control': 'private, no-store' } },
      );
    const { id } = await props.params;
    const body: unknown = await request.json();
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !('workItemId' in body) ||
      typeof body.workItemId !== 'string' ||
      !body.workItemId.trim() ||
      body.workItemId.length > 128
    )
      return Response.json(
        { error: 'COMMERCIAL_TRACKING_INPUT_INVALID' },
        { status: 400 },
      );
    try {
      const flow = await flowOrchestration.startCommercialTracking(
        context,
        id,
        body.workItemId,
      );
      return Response.json(
        { id: flow.id, state: flow.state },
        { status: 201, headers: { 'cache-control': 'private, no-store' } },
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'COMMERCIAL_TRACKING_BINDING_NOT_FOUND'
      )
        return Response.json(
          { error: 'RECORD_NOT_FOUND' },
          { status: 404, headers: { 'cache-control': 'private, no-store' } },
        );
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
