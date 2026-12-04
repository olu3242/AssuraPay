import { Webhook } from 'svix';

export function verifyResendWebhook(raw: string, headers: Headers, secret: string | undefined): { type: string; data: { email_id: string } } {
  if (!secret) throw new Error('RESEND_WEBHOOK_SECRET_REQUIRED');
  try {
    new Webhook(secret).verify(raw, {
      'svix-id': headers.get('svix-id') ?? '',
      'svix-timestamp': headers.get('svix-timestamp') ?? '',
      'svix-signature': headers.get('svix-signature') ?? '',
    });
    const body = JSON.parse(raw) as { type?: unknown; data?: { email_id?: unknown } };
    if (typeof body.type !== 'string' || typeof body.data?.email_id !== 'string') throw new Error('INVALID');
    return body as { type: string; data: { email_id: string } };
  } catch { throw new Error('PROVIDER_SIGNATURE_INVALID'); }
}
