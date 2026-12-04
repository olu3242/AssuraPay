import { describe, expect, it, vi } from 'vitest';
import { PaystackAdapter, paystackConfiguration, paystackReference } from './paystack';

const env = () => ({ PAYMENT_MODE: 'sandbox', LIVE_PAYMENTS_ENABLED: 'false', PAYSTACK_SECRET_KEY: 'sk_test_contract_only' });
const input = { providerKey: 'paystack', idempotencyKey: 'release-1', beneficiaryReference: 'RCP_test', amountMinor: 10000, currency: 'NGN' };

describe('Paystack sandbox adapter', () => {
  it('refuses live mode and live credentials before any request', () => {
    expect(() => paystackConfiguration({ ...env(), PAYMENT_MODE: 'live' })).toThrow('LIVE_PAYMENTS_NOT_AUTHORIZED');
    expect(() => paystackConfiguration({ ...env(), LIVE_PAYMENTS_ENABLED: 'true' })).toThrow('LIVE_PAYMENTS_NOT_AUTHORIZED');
    expect(() => paystackConfiguration({ ...env(), PAYSTACK_SECRET_KEY: 'sk_live_forbidden' })).toThrow('PAYSTACK_SANDBOX_KEY_REQUIRED');
  });
  it('uses a deterministic provider reference across retries without asserting settlement', async () => {
    const data = { domain: 'test', reference: paystackReference(input.idempotencyKey), amount: input.amountMinor, currency: 'NGN', status: 'pending' };
    const transport = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ status: true, data }));
    const adapter = new PaystackAdapter(env, transport);
    expect(await adapter.submitPayment(input)).toEqual({ providerReference: data.reference, status: 'ACCEPTED' });
    await adapter.submitPayment(input);
    expect(transport.mock.calls.map(([, options]) => JSON.parse(options!.body as string).reference)).toEqual([data.reference, data.reference]);
  });
  it('rejects provider amount mismatches and unknown statuses', async () => {
    const adapter = new PaystackAdapter(env, vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ status: true, data: { reference: paystackReference(input.idempotencyKey), amount: 1, currency: 'NGN', status: 'success' } })));
    await expect(adapter.submitPayment(input)).rejects.toThrow('PAYSTACK_TRANSFER_MISMATCH');
    await expect(adapter.submitPayment({ ...input, amountMinor: 1.5 })).rejects.toThrow('PROVIDER_AMOUNT_INVALID');
  });
  it('verifies transfer status from the provider and sanitizes outages', async () => {
    const adapter = new PaystackAdapter(env, vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ status: true, data: { reference: 'ref', status: 'success', domain: 'test' } })));
    expect(await adapter.getStatus({ providerKey: 'paystack', providerReference: 'ref' })).toEqual({ status: 'SETTLED' });
    const offline = new PaystackAdapter(env, vi.fn<typeof fetch>().mockRejectedValue(new Error('secret-provider-detail')));
    await expect(offline.getStatus({ providerKey: 'paystack', providerReference: 'ref' })).rejects.toThrow(/^PAYSTACK_UNAVAILABLE$/);
  });
});
