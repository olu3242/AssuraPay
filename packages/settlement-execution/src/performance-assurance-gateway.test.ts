import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { PerformanceAssuranceGateway } from './performance-assurance-gateway';

const input = { workspaceId: 'workspace', providerKey: 'paystack', idempotencyKey: 'release', beneficiaryReference: 'recipient', amountMinor: 10000, currency: 'NGN' };
async function harness() {
  const store = new InMemoryTrustStore();
  const records: Record<string, Record<string, unknown>> = {
    blueprintMilestones: { id: 'milestone', blueprintId: 'blueprint', budgetAmountMinor: 10000, currency: 'NGN' },
    performanceBlueprints: { id: 'blueprint', contractId: 'agreement', contractVersionId: 'document' },
    agreements: { id: 'agreement', status: 'EXECUTED' },
    documentVersions: { id: 'document', contractId: 'agreement', status: 'APPROVED', contentHash: 'a'.repeat(64) },
    signaturePackages: { id: 'signature', contractId: 'agreement', documentVersionId: 'document', documentHash: 'a'.repeat(64), status: 'COMPLETED' },
    agreementExecutionCertificates: { id: 'execution', packageId: 'signature', contractId: 'agreement', documentHash: 'a'.repeat(64), status: 'VALID' },
    paymentInstructions: { id: 'instruction', ...input, releaseRequestId: 'release' },
    releaseRequests: { id: 'release', milestoneId: 'milestone', status: 'CONDITIONS_MET', requestedAmountMinor: 10000, currency: 'NGN', financialEntitlementId: 'entitlement', invoiceId: 'invoice', fundReservationId: 'reservation' },
    financialEntitlements: { id: 'entitlement', milestoneId: 'milestone', status: 'CONFIRMED', paymentEligibilityId: 'eligibility', netPayableAmountMinor: 10000, currency: 'NGN' },
    paymentEligibilities: { id: 'eligibility', milestoneId: 'milestone', eligible: true, completionCertificateId: 'certificate', paymentTriggerRuleId: 'trigger' },
    paymentTriggerRules: { id: 'trigger', milestoneId: 'milestone', status: 'ACTIVE', amountMinor: 10000, currency: 'NGN' },
    completionCertificates: { id: 'certificate', milestoneId: 'milestone', status: 'CERTIFIED' },
    invoices: { id: 'invoice', milestoneId: 'milestone', status: 'APPROVED', financialEntitlementId: 'entitlement', amountMinor: 10000, currency: 'NGN' },
    fundReservations: { id: 'reservation', status: 'RESERVED', invoiceId: 'invoice', fundingCommitmentId: 'funding', reservedAmountMinor: 10000 },
    fundingCommitments: { id: 'funding', milestoneId: 'milestone', providerKey: 'paystack', committedAmountMinor: 10000, status: 'CONFIRMED', currency: 'NGN', providerConfirmationReference: 'bank-confirmation' },
    authorizationDecisions: { id: 'authorization', releaseRequestId: 'release', status: 'AUTHORIZED', amountMinor: 10000, currency: 'NGN', requiredApprovals: 1, requestedBy: 'requester' },
    financialApprovalDecisions: { id: 'vote', authorizationId: 'authorization', decision: 'APPROVE', approverId: 'independent-approver' },
  };
  for (const [collection, row] of Object.entries(records)) await store.append(collection, { ...row, workspaceId: 'workspace' });
  const provider = { submitPayment: vi.fn().mockResolvedValue({ status: 'ACCEPTED', providerReference: 'verified-ref' }), getStatus: vi.fn().mockResolvedValue({ status: 'PENDING' }) };
  return { store, provider, gateway: new PerformanceAssuranceGateway(store, provider) };
}

describe('performance assurance at the provider boundary', () => {
  it('requires the complete certified, funded and independently approved chain', async () => {
    const { gateway, provider } = await harness();
    await gateway.submitPayment(input);
    expect(provider.submitPayment).toHaveBeenCalledOnce();
  });
  it('refuses a revoked certificate, active hold and cross-workspace substitution before contacting the provider', async () => {
    for (const defect of ['revocation', 'hold', 'workspace', 'approval']) {
      const { gateway, store, provider } = await harness();
      if (defect === 'revocation') await store.replace('completionCertificates', { id: 'certificate', workspaceId: 'workspace', milestoneId: 'milestone', status: 'REVOKED' });
      if (defect === 'hold') await store.append('disputeHolds', { id: 'hold', workspaceId: 'workspace', releaseRequestId: 'release', active: true });
      if (defect === 'workspace') await store.replace('fundingCommitments', { id: 'funding', workspaceId: 'another-workspace', status: 'CONFIRMED' });
      if (defect === 'approval') await store.replace('financialApprovalDecisions', { id: 'vote', workspaceId: 'workspace', authorizationId: 'authorization', decision: 'APPROVE', approverId: 'requester' });
      await expect(gateway.submitPayment(input)).rejects.toThrow();
      expect(provider.submitPayment).not.toHaveBeenCalled();
    }
  });
});
