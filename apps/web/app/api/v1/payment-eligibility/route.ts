import { recordCollectionResponse } from '../../../../lib/record-route';
import { authorizedContextForRoute, errorResponse } from '../../../../lib/trust-app';

export async function GET(request: Request) { try { return await recordCollectionResponse(await authorizedContextForRoute(request), 'payment-eligibility', request.url); } catch(error) { return errorResponse(error); } }
