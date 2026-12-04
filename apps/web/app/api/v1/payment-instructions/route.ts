import { readCollection } from '../../../../lib/financial-reads';
import { errorResponse, authorizedContextForRoute, treasury, trustStore } from '../../../../lib/trust-app';
export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request); const body = await request.json();
    const authorized = (await trustStore.list<{workspaceId:string;releaseRequestId:string;amountMinor:number;currency:string;status:string}>('authorizationDecisions')).some((row) => row.workspaceId === context.activeWorkspaceId && row.releaseRequestId === body.releaseRequestId && row.amountMinor === body.amountMinor && row.currency === body.currency && row.status === 'AUTHORIZED');
    return Response.json(await treasury.payments.issue(context, { ...body, authorized }), { status: 201 });
  } catch (error) { return errorResponse(error); }
}

/**
 * Instructions sent to the provider, and what it reported back.
 *
 * Workspace-scoped and paged (`?limit=`, `?cursor=`). `lib/financial-reads.ts` explains why
 * pagination bounds the response rather than the query, and why no figure here is derived from
 * anything but rows.
 */
export async function GET(request: Request) {
  try {
    return Response.json(
      await readCollection(await authorizedContextForRoute(request), 'paymentInstructions', request.url),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
