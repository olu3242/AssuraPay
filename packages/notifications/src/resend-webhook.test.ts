import { Webhook } from 'svix';
import { describe, expect, it } from 'vitest';
import { verifyResendWebhook } from './resend-webhook';

describe('Resend callback verification', () => {
  it('requires the exact signed payload and current timestamp', () => {
    const secret = 'whsec_' + Buffer.from('contract-test-webhook-signing-key').toString('base64');
    const payload = JSON.stringify({ type: 'email.delivered', data: { email_id: 'message' } });
    const now = new Date();
    const headers = new Headers({ 'svix-id': 'event', 'svix-timestamp': String(Math.floor(now.getTime() / 1000)), 'svix-signature': new Webhook(secret).sign('event', now, payload) });
    expect(verifyResendWebhook(payload, headers, secret)).toEqual({ type: 'email.delivered', data: { email_id: 'message' } });
    expect(() => verifyResendWebhook(payload + ' ', headers, secret)).toThrow('PROVIDER_SIGNATURE_INVALID');
    headers.set('svix-timestamp', '1');
    expect(() => verifyResendWebhook(payload, headers, secret)).toThrow('PROVIDER_SIGNATURE_INVALID');
  });
});
