import { describe, expect, it, vi } from 'vitest';
import { PaystackAdapter, paystackConfiguration, paystackReference, paystackTransferReference } from './paystack';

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
  it('namespaces new transfer keys by workspace while retaining historical retry references', () => {
    const first = { ...input, workspaceId: 'buyer-one', providerReferenceScheme: 'workspace-v1' as const };
    expect(paystackTransferReference(first)).not.toBe(paystackTransferReference({ ...first, workspaceId: 'buyer-two' }));
    expect(paystackTransferReference(input)).toBe(paystackReference(input.idempotencyKey));
    expect(paystackTransferReference({ ...first, providerReferenceScheme: 'legacy-v0' })).toBe(paystackReference(input.idempotencyKey));
    expect(() => paystackTransferReference({ ...first, workspaceId: '' })).toThrow('PAYMENT_REFERENCE_SCOPE_REQUIRED');
  });
  it('recovers an uncertain transfer by reading its exact provider reference and beneficiary', async () => {
    const request = { ...input, workspaceId: 'buyer-one', providerReferenceScheme: 'workspace-v1' as const };
    const reference = paystackTransferReference(request);
    const transport = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('connection lost after submit'))
      .mockResolvedValueOnce(Response.json({ status: true, data: { domain: 'test', reference, amount: input.amountMinor, currency: 'NGN', recipient: { recipient_code: input.beneficiaryReference }, status: 'pending' } }));
    expect(await new PaystackAdapter(env, transport).submitPayment(request)).toEqual({ providerReference: reference, status: 'ACCEPTED' });
    expect(transport.mock.calls.map(([url, options]) => [url, options!.method])).toEqual([
      ['https://api.paystack.co/transfer', 'POST'], ['https://api.paystack.co/transfer/verify/' + reference, 'GET'],
    ]);
  });
  it('refuses uncertain transfer recovery when beneficiary differs or provider verification fails', async () => {
    for (const proof of [Response.json({ status: true, data: { reference: paystackReference(input.idempotencyKey), amount: input.amountMinor, currency: 'NGN', recipient: { recipient_code: 'RCP_other' }, status: 'success' } }), new Response('', { status: 404 })]) {
      const transport = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('uncertain')).mockResolvedValueOnce(proof);
      await expect(new PaystackAdapter(env, transport).submitPayment(input)).rejects.toThrow(/PAYSTACK_(TRANSFER_RECIPIENT_MISMATCH|UNAVAILABLE)/);
      expect(transport).toHaveBeenCalledTimes(2);
    }
  });
  it('verifies transfer status from the provider and sanitizes outages', async () => {
    const adapter = new PaystackAdapter(env, vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ status: true, data: { reference: 'ref', status: 'success', domain: 'test' } })));
    expect(await adapter.getStatus({ providerKey: 'paystack', providerReference: 'ref' })).toEqual({ status: 'SETTLED' });
    const offline = new PaystackAdapter(env, vi.fn<typeof fetch>().mockRejectedValue(new Error('secret-provider-detail')));
    await expect(offline.getStatus({ providerKey: 'paystack', providerReference: 'ref' })).rejects.toThrow(/^PAYSTACK_UNAVAILABLE$/);
  });
});
