import {
  errorResponse,
  orchestration,
  authorizedContextForRoute,
} from '../../../../lib/trust-app';
import { parseFieldPolicy } from '../../../../lib/field-proof';
import { FIELD_DELIVERY_PROOF_KIND } from '@assurapay/execution-orchestration';
export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    const body = await request.json();
    if (body?.kind === FIELD_DELIVERY_PROOF_KIND)
      parseFieldPolicy(body.description);
    return Response.json(
      await orchestration.evidence.defineRequirement(context, body),
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
