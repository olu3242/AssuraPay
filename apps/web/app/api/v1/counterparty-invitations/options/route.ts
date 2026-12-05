import { authorizedContextForRoute } from '../../../../../lib/trust-app';
import { invitationOptions, invitationOrigin, invitationErrorResponse } from '../../../../../lib/counterparty-invitations';
export async function GET(request: Request) { try { const context = await authorizedContextForRoute(request); return await invitationOptions(request, context); } catch(error) { return invitationErrorResponse(error); } }
