import { authorizedContextForRoute } from '../../../../../lib/trust-app';
import { recoverInvitations, invitationOrigin, invitationErrorResponse } from '../../../../../lib/counterparty-invitations';
export async function POST(request: Request) { try { invitationOrigin(request); const context = await authorizedContextForRoute(request); return await recoverInvitations(request, context); } catch(error) { return invitationErrorResponse(error); } }
