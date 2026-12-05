import { authorizedContextForRoute } from '../../../../lib/trust-app';
import { manageInvitations, invitationOrigin, invitationErrorResponse } from '../../../../lib/counterparty-invitations';
export async function GET(request: Request) { try { const context = await authorizedContextForRoute(request); return await manageInvitations(request, context); } catch(error) { return invitationErrorResponse(error); } }
export async function POST(request: Request) { try { invitationOrigin(request); const context = await authorizedContextForRoute(request); return await manageInvitations(request, context); } catch(error) { return invitationErrorResponse(error); } }
