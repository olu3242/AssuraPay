import { agreements, authorizedContextForRoute, errorResponse } from '../../../../../../../lib/trust-app';
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try { return Response.json(await agreements.authoring.publishTemplate(await authorizedContextForRoute(request), params.id)); } catch (error) { return errorResponse(error); }
}
