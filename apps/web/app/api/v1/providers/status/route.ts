import { authorizedContextForRoute, errorResponse, trustStore, workspaceScoped } from '../../../../../lib/trust-app';
import type { ProviderEvent } from '../../../../../lib/provider-events';

/** Configuration and queue evidence, deliberately separate from live provider certification. */
export async function GET(request: Request) {
  try {
    const context = workspaceScoped(await authorizedContextForRoute(request));
    const events = (await trustStore.list<ProviderEvent>('providerEvents')).filter((row) => row.workspaceId === context.activeWorkspaceId);
    return Response.json({ mode: 'sandbox', livePaymentsEnabled: false,
      paystack: { configured: Boolean(process.env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')), providerApproval: 'REQUIRED_BEFORE_LIVE' },
      resend: { configured: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM), verifiedSender: 'CHECK_IN_PROVIDER_DASHBOARD' },
      institutionalCustody: { configured: false, status: 'PARTNER_SELECTION_AND_AGREEMENT_REQUIRED' },
      events: { pending: events.filter((row) => row.status === 'RECEIVED').length, processed: events.filter((row) => row.status === 'PROCESSED').length, deadLettered: events.filter((row) => row.status === 'DEAD_LETTERED').length },
    });
  } catch (error) { return errorResponse(error); }
}
