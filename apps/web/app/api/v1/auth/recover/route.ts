import { credentialRecovery } from '../../../../../lib/credential-recovery';
export async function POST(request: Request) { return credentialRecovery(request, 'request'); }
