import { createHash } from 'node:crypto';
import { withTrustScope } from '@assurapay/database';
import { verifyPaystackWebhook } from '@assurapay/settlement-execution';
import { verifyResendWebhook } from '@assurapay/notifications';
import { trustStore, requireReadyPersistence } from './persistence';
import { receiveProviderEvent } from './provider-events';

/** Scope comes from a deployment binding, never from a webhook field or request header. */
export async function providerWebhook(request: Request, provider: 'paystack' | 'resend'): Promise<Response> {
  try {
    const prefix = provider.toUpperCase();
    const tenantId = process.env[`${prefix}_WEBHOOK_TENANT_ID`];
    const workspaceId = process.env[`${prefix}_WEBHOOK_WORKSPACE_ID`];
    if (!tenantId || !workspaceId) return Response.json({ error: 'PROVIDER_WEBHOOK_BINDING_REQUIRED' }, { status: 503 });
    if (Number(request.headers.get('content-length') ?? 0) > 1_048_576) return new Response(null, { status: 413 });
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 1_048_576) return new Response(null, { status: 413 });
    let eventType: string, subjectReference: string, eventKey: string;
    if (provider === 'paystack') {
      verifyPaystackWebhook(raw, request.headers, process.env);
      const body = JSON.parse(raw) as { event?: unknown; data?: { id?: unknown; reference?: unknown } };
      if (typeof body.event !== 'string' || typeof body.data?.reference !== 'string') return Response.json({ error: 'PROVIDER_EVENT_INVALID' }, { status: 400 });
      eventType = body.event; subjectReference = body.data.reference;
      eventKey = `${eventType}:${body.data.id ?? subjectReference}`;
    } else {
      const body = verifyResendWebhook(raw, request.headers, process.env.RESEND_WEBHOOK_SECRET);
      eventType = body.type; subjectReference = body.data.email_id; eventKey = request.headers.get('svix-id')!;
    }
    await requireReadyPersistence();
    const result = await withTrustScope({ tenantId, workspaceId, actorId: `provider-${provider}` }, () => receiveProviderEvent(trustStore, { tenantId, workspaceId, provider, eventType, eventKey, subjectReference, payloadDigest: createHash('sha256').update(raw).digest('hex') }));
    return Response.json({ accepted: true, duplicate: result.duplicate });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const status = code === 'PROVIDER_SIGNATURE_INVALID' ? 401 : code === 'PROVIDER_EVENT_PAYLOAD_MISMATCH' ? 409 : code.endsWith('_REQUIRED') ? 503 : error instanceof SyntaxError ? 400 : 503;
    return Response.json({ error: status === 401 ? 'PROVIDER_SIGNATURE_INVALID' : status === 409 ? 'PROVIDER_EVENT_PAYLOAD_MISMATCH' : status === 400 ? 'PROVIDER_EVENT_INVALID' : 'PROVIDER_WEBHOOK_UNAVAILABLE' }, { status });
  }
}
