import { trust, authorizedContextForRoute, errorResponse } from '../../../../../../../lib/trust-app'; export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try { const context = await authorizedContextForRoute(request); return Response.json(await trust.legal.acceptPolicy(context, params.id, await request.json()), { status: 201 }); } catch (error) { return errorResponse(error); }
}
