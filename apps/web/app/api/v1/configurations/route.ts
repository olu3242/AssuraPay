import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../lib/trust-app';
import { configurations } from '../../../../lib/configuration-app';
export async function GET(request: Request) {
  try {
    return Response.json(
      await configurations.list(await authorizedContextForRoute(request)),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    const input = await request.json();
    if (input.kind === 'layout') {
      const { recordType } = await import('../../../../lib/record-reads');
      if (
        !recordType(input.payload?.objectType) ||
        !Array.isArray(input.payload?.relatedLists) ||
        input.payload.relatedLists.some((id: string) => !recordType(id))
      )
        throw new Error('CONFIGURATION_OBJECT_INVALID');
    }
    return Response.json(await configurations.create(context, input), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
