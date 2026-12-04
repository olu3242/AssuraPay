import { agreements, authorizedContextForRoute, errorResponse } from '../../../../lib/trust-app';
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try { const context = await authorizedContextForRoute(request); const body = await request.json(); return Response.json(await agreements.approvals.policy(context, body.steps), { status: 201 }); } catch (error) { return errorResponse(error); }
}
