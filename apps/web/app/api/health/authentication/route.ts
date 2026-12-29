import { randomUUID } from 'node:crypto';
import { loadSupabaseAuthenticationConfig } from '@assurapay/shared';
import { authenticationReadiness } from '../../../../lib/integration-readiness';
export const dynamic = 'force-dynamic';

/** Provider connectivity/configuration only; never a claim of account, SMTP or MFA certification. */
export async function GET(): Promise<Response> {
  const correlationId = randomUUID();
  const headers = { 'Cache-Control': 'no-store', 'x-correlation-id': correlationId };
  const configuration = authenticationReadiness(process.env, true);
  if (!configuration.ready) return Response.json({ ...configuration, correlationId }, { status: 503, headers });
  try {
    const { url, key } = loadSupabaseAuthenticationConfig(process.env);
    const response = await fetch(url + '/auth/v1/settings', { headers: { apikey: key }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error('AUTHENTICATION_PROVIDER_UNAVAILABLE');
    const settings = await response.json();
    if (!settings || settings.external?.email !== true || settings.disable_signup !== false) return Response.json({ ready: false, code: 'EMAIL_AUTHENTICATION_POLICY_REQUIRED', correlationId }, { status: 503, headers });
    if (!settings || settings.mailer_autoconfirm !== false) return Response.json({ ready: false, code: 'EMAIL_CONFIRMATION_POLICY_REQUIRED', correlationId }, { status: 503, headers });
    return Response.json({ ready: true, code: 'AUTHENTICATION_PROVIDER_REACHABLE', emailConfirmationRequired: true, accountJourneyCertified: false, correlationId }, { headers });
  } catch {
    return Response.json({ ready: false, code: 'AUTHENTICATION_PROVIDER_UNAVAILABLE', correlationId }, { status: 503, headers });
  }
}
