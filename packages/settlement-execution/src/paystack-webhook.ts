import { createHmac, timingSafeEqual } from 'node:crypto';

/** Current timestamped Paystack signature, with explicit opt-in for legacy accounts. */
export function verifyPaystackWebhook(raw: string, headers: Headers, environment: Record<string, string | undefined>, nowSeconds = Math.floor(Date.now() / 1000)): void {
  const signature = headers.get('paystack-signature');
  const secrets = (environment.PAYSTACK_WEBHOOK_SECRETS ?? environment.PAYSTACK_WEBHOOK_SECRET ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  const matches = (expected: Buffer, hex: string) => /^[a-f0-9]{128}$/.test(hex) && timingSafeEqual(expected, Buffer.from(hex, 'hex'));
  if (signature) {
    const fields = signature.split(',').map((part) => part.trim());
    const timestamps = fields.filter((part) => part.startsWith('t='));
    const timestamp = timestamps[0]?.slice(2) ?? '';
    if (timestamps.length !== 1 || !/^\d+$/.test(timestamp) || Math.abs(Number(timestamp) - nowSeconds) > 300) throw new Error('PROVIDER_SIGNATURE_INVALID');
    const signatures = fields.filter((part) => part.startsWith('v1=')).map((part) => part.slice(part.indexOf(':') + 1));
    if (secrets.some((secret) => signatures.some((value) => matches(createHmac('sha512', secret).update(timestamp + '.').update(raw).digest(), value)))) return;
    throw new Error('PROVIDER_SIGNATURE_INVALID');
  }
  if (environment.PAYSTACK_ALLOW_LEGACY_WEBHOOKS === 'true' && environment.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')) {
    const expected = createHmac('sha512', environment.PAYSTACK_SECRET_KEY).update(raw).digest();
    if (matches(expected, headers.get('x-paystack-signature') ?? '')) return;
  }
  throw new Error('PROVIDER_SIGNATURE_INVALID');
}
