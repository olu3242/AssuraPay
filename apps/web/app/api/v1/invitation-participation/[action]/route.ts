import { authorizedContextForRoute } from '../../../../../lib/trust-app';
import { invitationParticipation, invitationOrigin, invitationErrorResponse } from '../../../../../lib/counterparty-invitations';
export async function POST(request: Request, { params }: { params: { action: string } }) { try { invitationOrigin(request); const context = await authorizedContextForRoute(request); return await invitationParticipation(request, params.action, context); } catch(error) { return invitationErrorResponse(error); } }
