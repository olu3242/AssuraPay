import { authorizedContextForRoute } from '../../../../lib/trust-app';
import { invitationParticipation, invitationOrigin, invitationErrorResponse } from '../../../../lib/counterparty-invitations';
export async function GET(request: Request) { try { const context = await authorizedContextForRoute(request); return await invitationParticipation(request, undefined, context); } catch(error) { return invitationErrorResponse(error); } }
