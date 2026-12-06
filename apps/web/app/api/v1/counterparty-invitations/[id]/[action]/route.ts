import { authorizedContextForRoute } from '../../../../../../lib/trust-app';
import { invitationManagementAction, invitationOrigin, invitationErrorResponse } from '../../../../../../lib/counterparty-invitations';
export async function POST(
  request: Request,
  props: { params: Promise<{ id: string; action: string }> }
) {
  const params = await props.params;
  try { invitationOrigin(request); const context = await authorizedContextForRoute(request); return await invitationManagementAction(request, params.id, params.action, context); } catch(error) { return invitationErrorResponse(error); }
}
