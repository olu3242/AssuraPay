import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { PerformanceAssuranceGateway } from './performance-assurance-gateway';

// Contract fixtures exercise the last provider boundary; they are never evidence of a provider transfer.
async function fixture(amountMinor = 5_000_000_000) {
  const store = new InMemoryTrustStore();
  const input = { workspaceId: 'buyer', providerKey: 'paystack', idempotencyKey: 'instruction', beneficiaryReference: 'recipient', amountMinor, currency: 'NGN' };
  const records: Record<string, Record<string, unknown>> = {
    blueprintMilestones: { id: 'milestone', blueprintId: 'blueprint', budgetAmountMinor: amountMinor, currency: 'NGN' },
    performanceBlueprints: { id: 'blueprint', contractId: 'agreement', contractVersionId: 'document' },
    agreements: { id: 'agreement', status: 'EXECUTED' },
    documentVersions: { id: 'document', contractId: 'agreement', status: 'APPROVED', contentHash: 'a'.repeat(64) },
    signaturePackages: { id: 'signature', contractId: 'agreement', documentVersionId: 'document', documentHash: 'a'.repeat(64), status: 'COMPLETED' },
    agreementExecutionCertificates: { id: 'execution', packageId: 'signature', contractId: 'agreement', documentHash: 'a'.repeat(64), status: 'VALID' },
    paymentInstructions: { id: 'instruction', ...input, releaseRequestId: 'release' },
    releaseRequests: { id: 'release', milestoneId: 'milestone', status: 'CONDITIONS_MET', requestedAmountMinor: amountMinor, currency: 'NGN', financialEntitlementId: 'entitlement', invoiceId: 'invoice', fundReservationId: 'reservation' },
    financialEntitlements: { id: 'entitlement', milestoneId: 'milestone', status: 'CONFIRMED', paymentEligibilityId: 'eligibility', netPayableAmountMinor: amountMinor, currency: 'NGN' },
    paymentEligibilities: { id: 'eligibility', milestoneId: 'milestone', eligible: true, completionCertificateId: 'certificate', paymentTriggerRuleId: 'trigger' },
    paymentTriggerRules: { id: 'trigger', milestoneId: 'milestone', status: 'ACTIVE', amountMinor, currency: 'NGN' },
    completionCertificates: { id: 'certificate', milestoneId: 'milestone', status: 'CERTIFIED' },
    invoices: { id: 'invoice', milestoneId: 'milestone', status: 'APPROVED', financialEntitlementId: 'entitlement', amountMinor, currency: 'NGN' },
    fundReservations: { id: 'reservation', status: 'RESERVED', invoiceId: 'invoice', fundingCommitmentId: 'funding', reservedAmountMinor: amountMinor },
    fundingCommitments: { id: 'funding', milestoneId: 'milestone', providerKey: 'paystack', committedAmountMinor: amountMinor, status: 'CONFIRMED', currency: 'NGN', providerConfirmationReference: 'test-only-funding-fixture' },
    authorizationDecisions: { id: 'authorization', releaseRequestId: 'release', status: 'AUTHORIZED', amountMinor, currency: 'NGN', requiredApprovals: 1, requestedBy: 'buyer' },
    financialApprovalDecisions: { id: 'vote', authorizationId: 'authorization', decision: 'APPROVE', approverId: 'independent-finance' },
  };
  for (const [collection, record] of Object.entries(records)) await store.append(collection, { ...record, workspaceId: 'buyer' });
  const provider = { submitPayment: vi.fn().mockResolvedValue({ status: 'ACCEPTED', providerReference: 'unit-contract-only' }), getStatus: vi.fn() };
  const change = async (collection: string, changes: Record<string, unknown>) => { const original = records[collection]; if (typeof original.id !== 'string') throw new Error('FIXTURE_ID_REQUIRED'); return store.replace(collection, { ...original, ...changes, workspaceId: 'buyer', id: original.id }); };
  return { store, input, provider, change, gateway: new PerformanceAssuranceGateway(store, provider) };
}

describe('FE05/FE09: no blank cheque at the financial provider boundary', () => {
  it('allows the complete NGN 50M prospective procurement contract fixture', async () => {
    const { gateway, provider, input } = await fixture();
    await gateway.submitPayment(input);
    expect(provider.submitPayment).toHaveBeenCalledOnce();
    expect(provider.submitPayment).toHaveBeenCalledWith({ ...input, providerReferenceScheme: 'legacy-v0' });
  });
  it.each<[string, Record<string, unknown>]>([
    ['financialEntitlements', { netPayableAmountMinor: 1 }],
    ['invoices', { amountMinor: 1 }],
    ['fundingCommitments', { committedAmountMinor: 1 }],
    ['fundingCommitments', { providerKey: 'another-provider' }],
    ['paymentTriggerRules', { amountMinor: Number.NaN }],
    ['financialEntitlements', { netPayableAmountMinor: Number.POSITIVE_INFINITY }],
    ['agreementExecutionCertificates', { status: 'REVOKED' }],
    ['documentVersions', { contentHash: 'b'.repeat(64) }],
    ['blueprintMilestones', { budgetAmountMinor: 1 }],
  ])('rechecks current %s amounts and provenance before contacting a provider', async (collection, changes) => {
    const { gateway, input, provider, change } = await fixture();
    await change(collection, changes);
    await expect(gateway.submitPayment(input)).rejects.toThrow();
    expect(provider.submitPayment).not.toHaveBeenCalled();
  });
  it('resolves canonical Engine 16 versions to the signed document and preserves earned rights on a superseded version', async () => {
    for (const status of ['ACTIVE', 'SUPERSEDED']) {
      const { gateway, input, provider, store, change } = await fixture();
      await store.append('contractVersionsV2', { id: 'executed-version', workspaceId: 'buyer', contractId: 'agreement', number: 1, kind: 'EXECUTED', documentReference: 'signed-contract', documentHash: 'a'.repeat(64), executionCertificateId: 'execution', status, createdAt: '2026-12-05T00:00:00.000Z' });
      await change('performanceBlueprints', { contractVersionId: 'executed-version' });
      await gateway.submitPayment(input);
      expect(provider.submitPayment).toHaveBeenCalledOnce();
    }
  });
  it('refuses a registered version that substitutes another execution certificate', async () => {
    const { gateway, input, provider, store, change } = await fixture();
    await store.append('contractVersionsV2', { id: 'executed-version', workspaceId: 'buyer', contractId: 'agreement', documentHash: 'a'.repeat(64), executionCertificateId: 'unrelated-execution', status: 'ACTIVE' });
    await change('performanceBlueprints', { contractVersionId: 'executed-version' });
    await expect(gateway.submitPayment(input)).rejects.toThrow('PAYMENT_EXECUTED_AGREEMENT_REQUIRED');
    expect(provider.submitPayment).not.toHaveBeenCalled();
  });
  it('rejects aggregate over-release even when separate reservations each appear sufficient', async () => {
    const { gateway, store, input, provider } = await fixture(60);
    const [entitlement] = await store.list<{ id: string }>('financialEntitlements');
    await store.replace('financialEntitlements', { ...entitlement, netPayableAmountMinor: 100 });
    const [invoice] = await store.list<{ id: string }>('invoices');
    await store.replace('invoices', { ...invoice, amountMinor: 100 });
    await store.append('releaseRequests', { id: 'other-release', workspaceId: 'buyer', financialEntitlementId: 'entitlement', invoiceId: 'invoice', fundReservationId: 'other-reservation', requestedAmountMinor: 60, status: 'CONDITIONS_MET' });
    await expect(gateway.submitPayment(input)).rejects.toThrow('PAYMENT_ENTITLEMENT_EXCEEDED');
    expect(provider.submitPayment).not.toHaveBeenCalled();
  });
  it('does not consume entitlement room for a cancelled release', async () => {
    const { gateway, store, input, provider } = await fixture(60);
    await store.append('releaseRequests', { id: 'cancelled-release', workspaceId: 'buyer', financialEntitlementId: 'entitlement', invoiceId: 'invoice', requestedAmountMinor: 60, status: 'CANCELLED' });
    await gateway.submitPayment(input);
    expect(provider.submitPayment).toHaveBeenCalledOnce();
  });
  it('refuses aggregate over-invoicing even when entitlement and separate reservations have room', async () => {
    const { gateway, store, input, provider, change } = await fixture(60);
    await change('financialEntitlements', { netPayableAmountMinor: 300 });
    await change('invoices', { amountMinor: 100 });
    await store.append('releaseRequests', { id: 'another-invoice-claim', workspaceId: 'buyer', financialEntitlementId: 'entitlement', invoiceId: 'invoice', milestoneId: 'milestone', requestedAmountMinor: 60, status: 'DRAFT' });
    await expect(gateway.submitPayment(input)).rejects.toThrow('PAYMENT_INVOICE_EXCEEDED');
    expect(provider.submitPayment).not.toHaveBeenCalled();
  });
  it('refuses two different payment instructions drawing on the same release', async () => {
    const { gateway, store, input, provider } = await fixture();
    const [original] = await store.list<{ id: string }>('paymentInstructions');
    await store.append('paymentInstructions', { ...original, id: 'another-instruction', idempotencyKey: 'another-key', status: 'SUBMITTED' });
    await expect(gateway.submitPayment(input)).rejects.toThrow('PAYMENT_RELEASE_AMOUNT_EXCEEDED');
    expect(provider.submitPayment).not.toHaveBeenCalled();
  });
  it.each([0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid settlement amount %s', async amount => {
    const { gateway, input, provider } = await fixture(amount);
    await expect(gateway.submitPayment(input)).rejects.toThrow();
    expect(provider.submitPayment).not.toHaveBeenCalled();
  });
});
