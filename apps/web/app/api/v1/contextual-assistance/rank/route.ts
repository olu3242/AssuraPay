import {
  authorizedContextForRoute,
  errorResponse,
  trust,
} from '../../../../../lib/trust-app';
import { contextualAssistance } from '../../../../../lib/contextual-assistance';
import { prioritizeWorkspaceFindings } from '../../../../../lib/workspace-advisory';

export const runtime = 'nodejs';
export const maxDuration = 15;

/** POST consumes a single-use identity assertion: one explicit request, no automatic inference.
 * Scope and effective keys come exclusively from the authenticated workspace, never the request body.
 */
export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    const findings = await contextualAssistance(
      context,
      await trust.permissions.effectiveKeys(context),
    );
    return Response.json(await prioritizeWorkspaceFindings(context, findings), {
      headers: { 'cache-control': 'private, no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
