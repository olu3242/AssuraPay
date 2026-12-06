import { authorizedContextForRoute } from '../../../../../lib/trust-app';
import { bulkInvitations, invitationOrigin, invitationErrorResponse } from '../../../../../lib/counterparty-invitations';
export async function POST(request: Request) { try { invitationOrigin(request); const context = await authorizedContextForRoute(request); return await bulkInvitations(request, context); } catch(error) { return invitationErrorResponse(error); } }
