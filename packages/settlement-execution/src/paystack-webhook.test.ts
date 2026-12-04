import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyPaystackWebhook } from './paystack-webhook';

describe('Paystack webhook authenticity and replay bounds', () => {
  const raw = '{"event":"transfer.success","data":{"reference":"reference"}}';
  const secret = 'whsec_contract-test-signing-key';
  const signed = (timestamp: number) => new Headers({ 'paystack-signature': `t=${timestamp},v1=whk_test:${createHmac('sha512', secret).update(timestamp + '.' + raw).digest('hex')}` });
  it('verifies exact bytes and refuses tampering and stale delivery signatures', () => {
    expect(() => verifyPaystackWebhook(raw, signed(1000), { PAYSTACK_WEBHOOK_SECRET: secret }, 1000)).not.toThrow();
    expect(() => verifyPaystackWebhook(raw + ' ', signed(1000), { PAYSTACK_WEBHOOK_SECRET: secret }, 1000)).toThrow('PROVIDER_SIGNATURE_INVALID');
    expect(() => verifyPaystackWebhook(raw, signed(1000), { PAYSTACK_WEBHOOK_SECRET: secret }, 1400)).toThrow('PROVIDER_SIGNATURE_INVALID');
  });
  it('supports rotation and prevents downgrade to an unsigned or legacy request', () => {
    expect(() => verifyPaystackWebhook(raw, signed(1000), { PAYSTACK_WEBHOOK_SECRETS: 'whsec_old,' + secret }, 1000)).not.toThrow();
    expect(() => verifyPaystackWebhook(raw, new Headers(), { PAYSTACK_WEBHOOK_SECRET: secret }, 1000)).toThrow('PROVIDER_SIGNATURE_INVALID');
  });
});
