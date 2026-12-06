import { publicInvitationSession } from '../../../../../lib/counterparty-invitations';
export async function GET(request: Request) { return publicInvitationSession(request); }
export async function POST(request: Request) { return publicInvitationSession(request); }
