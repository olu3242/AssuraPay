import { recordCollectionResponse } from '../../../../lib/record-route';
import {
  governance,
  authorizedContextForRoute,
  errorResponse,
} from '../../../../lib/trust-app';
export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(
      await governance.milestones.create(context, await request.json()),
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request) { try { return await recordCollectionResponse(await authorizedContextForRoute(request), 'milestones', request.url); } catch(error) { return errorResponse(error); } }
