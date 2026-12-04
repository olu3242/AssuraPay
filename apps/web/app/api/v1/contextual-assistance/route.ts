import {
  authorizedContextForRoute,
  errorResponse,
  trust,
} from '../../../../lib/trust-app';
import { contextualAssistance } from '../../../../lib/contextual-assistance';
export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(
      await contextualAssistance(
        context,
        await trust.permissions.effectiveKeys(context),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
