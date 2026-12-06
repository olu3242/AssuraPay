import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@assurapay/shared';
import { paystackReference } from '@assurapay/settlement-execution';

vi.mock('./persistence', async () => {
  const { InMemoryTrustStore } = await import('@assurapay/database');
  return { trustStore: new InMemoryTrustStore() };
});
import { executeProviderOperation } from './provider-operations';

const context = (workspaceId: string): RequestContext => ({
  actorUserId: 'operator',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: workspaceId,
  memberships: [workspaceId],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'provider-test',
});
const body = {
  email: 'payer@example.test',
  amountMinor: 10000,
  currency: 'NGN',
};
const sandbox = () => {
  vi.stubEnv('PAYSTACK_SECRET_KEY', 'sk_test_adapter_test');
  vi.stubEnv('PAYMENT_PROVIDER', 'paystack');
  vi.stubEnv('PAYMENT_MODE', 'sandbox');
  vi.stubEnv('LIVE_PAYMENTS_ENABLED', 'false');
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('provider operation recovery', () => {
  it('returns a durable duplicate receipt and rejects payload drift without resending', async () => {
    sandbox();
    const send = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          status: true,
          data: {
            reference: paystackReference('operation-dedupe:once'),
            status: 'pending',
            authorization_url: 'https://checkout.paystack.com/example',
            authorization: { reusable: true },
          },
        }),
      );
    vi.stubGlobal('fetch', send);
    const caller = context('operation-dedupe');
    expect(
      await executeProviderOperation(caller, 'collections', body, 'once'),
    ).toMatchObject({ checkoutUrl: 'https://checkout.paystack.com/example' });
    const receipt = await executeProviderOperation(
      caller,
      'collections',
      body,
      'once',
    );
    expect(receipt).toMatchObject({ duplicate: true });
    expect(receipt).not.toHaveProperty('authorization');
    expect(receipt).not.toHaveProperty('checkoutUrl');
    await expect(
      executeProviderOperation(
        caller,
        'collections',
        { ...body, amountMinor: 20000 },
        'once',
      ),
    ).rejects.toThrow('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH');
    expect(send).toHaveBeenCalledOnce();
  });
  it('requires reconciliation after a network outcome is unknown', async () => {
    sandbox();
    const send = vi
      .fn()
      .mockRejectedValue(new Error('private upstream diagnostic'));
    vi.stubGlobal('fetch', send);
    const caller = context('operation-uncertain');
    await expect(
      executeProviderOperation(caller, 'collections', body, 'once'),
    ).rejects.toThrow('PAYSTACK_UNAVAILABLE');
    await expect(
      executeProviderOperation(caller, 'collections', body, 'once'),
    ).rejects.toThrow('PROVIDER_OUTCOME_REQUIRES_RECONCILIATION');
    expect(send).toHaveBeenCalledOnce();
  });
  it('refuses a release approval as authority to refund a collection', async () => {
    sandbox();
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    await expect(
      executeProviderOperation(
        context('operation-refund'),
        'refunds',
        {
          ...body,
          authorizationId: 'release-approval',
          reference: 'collection',
          reason: 'Return payment',
        },
        'once',
      ),
    ).rejects.toThrow('PROVIDER_INPUT_REQUIRED:refundRequestId');
    expect(send).not.toHaveBeenCalled();
  });
});
