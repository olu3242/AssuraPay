import { authorizedContextForRoute } from '../../../../../lib/trust-app';
import { invitationParticipation, invitationOrigin, invitationErrorResponse } from '../../../../../lib/counterparty-invitations';
export async function POST(request: Request, props: { params: Promise<{ action: string }> }) {
  const params = await props.params;
  try { invitationOrigin(request); const context = await authorizedContextForRoute(request); return await invitationParticipation(request, params.action, context); } catch(error) { return invitationErrorResponse(error); }
}
