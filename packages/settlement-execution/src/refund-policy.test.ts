import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { RequestContext } from '@assurapay/shared';
import { RefundPolicyService } from './refund-policy';
const context: RequestContext = {
  actorUserId: 'requester',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'refund',
};
async function fixture() {
  const store = new InMemoryTrustStore();
  await store.append('providerOperations', {
    id: 'collection',
    workspaceId: 'workspace',
    operation: 'collections',
    reference: 'paid',
  });
  const refund = vi.fn().mockResolvedValue({ id: 7, status: 'pending' });
  const service = new RefundPolicyService(store, {
    verifyCollection: async () => ({
      status: 'success',
      amount: 10000,
      currency: 'NGN',
    }),
    refund,
  });
  const request = await service.create(context, {
    collectionReference: 'paid',
    amountMinor: 5000,
    currency: 'NGN',
    reason: 'Return original collection',
  });
  return { store, service, request, refund };
}
describe('collection-bound refund authorization', () => {
  it('requires an independent approval and consumes it once', async () => {
    const { service, request, refund } = await fixture();
    await expect(service.approve(context, request.id)).rejects.toThrow(
      'REFUND_SELF_APPROVAL_DENIED',
    );
    await expect(service.submit(context, request.id)).rejects.toThrow(
      'REFUND_INDEPENDENT_APPROVAL_REQUIRED',
    );
    await service.approve(
      { ...context, actorUserId: 'independent-approver' },
      request.id,
    );
    await service.submit(context, request.id);
    expect(await service.submit(context, request.id)).toMatchObject({
      duplicate: true,
    });
    expect(refund).toHaveBeenCalledOnce();
    expect(refund).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionReference: 'paid',
        amountMinor: 5000,
      }),
    );
  });
  it('rejects cross-workspace access and a second reservation of the collection', async () => {
    const { service, request } = await fixture();
    await expect(
      service.approve(
        { ...context, activeWorkspaceId: 'other', memberships: ['other'] },
        request.id,
      ),
    ).rejects.toThrow('REFUND_REQUEST_NOT_FOUND');
    await expect(
      service.create(context, {
        collectionReference: 'paid',
        amountMinor: 5000,
        currency: 'NGN',
        reason: 'Duplicate',
      }),
    ).rejects.toThrow('REFUND_COLLECTION_ALREADY_RESERVED');
  });
  it('retains an uncertain submission without sending it twice', async () => {
    const { service, request, refund } = await fixture();
    await service.approve(
      { ...context, actorUserId: 'independent' },
      request.id,
    );
    refund.mockRejectedValue(new Error('PROVIDER_UNAVAILABLE'));
    await expect(service.submit(context, request.id)).rejects.toThrow(
      'PROVIDER_UNAVAILABLE',
    );
    await expect(service.submit(context, request.id)).rejects.toThrow(
      'REFUND_INDEPENDENT_APPROVAL_REQUIRED',
    );
    expect(refund).toHaveBeenCalledOnce();
  });
});
