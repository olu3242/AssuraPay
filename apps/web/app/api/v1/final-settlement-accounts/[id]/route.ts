import { authorizedContextForRoute, errorResponse } from '../../../../../lib/trust-app';
import { recordResponse } from '../../../../../lib/record-route';

/**
 * One final settlement account in the caller's active workspace, with the records it is attached to.
 *
 * `lib/record-reads.ts` explains the link graph and why a record in another workspace is answered as
 * absent rather than as forbidden.
 */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    return await recordResponse(await authorizedContextForRoute(request), 'final-settlement-accounts', params.id);
  } catch (error) {
    return errorResponse(error);
  }
}
