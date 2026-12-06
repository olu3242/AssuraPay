import { agreements, authorizedContextForRoute, errorResponse } from '../../../../../../../lib/trust-app';
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try { return Response.json(await agreements.authoring.publishTemplate(await authorizedContextForRoute(request), params.id)); } catch (error) { return errorResponse(error); }
}
