import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../../../lib/trust-app';
import {
  RefundPolicyService,
  PaystackAdapter,
} from '@assurapay/settlement-execution';
export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    return Response.json(
      await new RefundPolicyService(
        trustStore,
        new PaystackAdapter(() => process.env),
      ).approve(await authorizedContextForRoute(request), params.id),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
