import { authorizedContextForRoute, errorResponse } from '../../../../../../lib/trust-app';
import { executeProviderOperation } from '../../../../../../lib/provider-operations';
export async function POST(request: Request) {
  try { const context = await authorizedContextForRoute(request); return Response.json(await executeProviderOperation(context, 'resolve-beneficiary', await request.json(), request.headers.get('idempotency-key'))); }
  catch (error) { return errorResponse(error); }
}
