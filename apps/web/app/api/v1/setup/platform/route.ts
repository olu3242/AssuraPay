import {
  authorizedContextForRoute,
  errorResponse,
} from '../../../../../lib/trust-app';
import { getSetupReaders } from '../../../../../lib/setup-api';
export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(await (await getSetupReaders()).platform(context), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
