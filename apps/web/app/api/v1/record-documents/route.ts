import {
  authorizedContextForRoute,
  errorResponse,
  trust,
  trustStore,
} from '../../../../lib/trust-app';
import { recordDocuments } from '../../../../lib/record-documents';
export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request),
      params = new URL(request.url).searchParams;
    return Response.json(
      await recordDocuments(
        trustStore,
        context,
        params.get('type') ?? '',
        params.get('id') ?? '',
        await trust.permissions.effectiveKeys(context),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
