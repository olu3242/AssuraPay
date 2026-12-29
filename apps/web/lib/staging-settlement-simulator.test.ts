import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore, withTrustScope } from '@assurapay/database';
import { EscrowFundingAssuranceEngine } from '@assurapay/settlement-assurance';
import {
  PaymentExecutionEngine,
  PerformanceAssuranceGateway,
  ReconciliationLedgerEngine,
  FinalSettlementEngine,
} from '@assurapay/settlement-execution';
import {
  SIMULATED_PROVIDER,
  stagingSettlementSimulator,
} from './staging-settlement-simulator';
import type { RequestContext } from '@assurapay/shared';
const context: RequestContext = {
  actorUserId: 'qa-operator',
  sessionId: 'qa-session',
  identityAssuranceLevel: 'IAL2_VERIFIED',
  tenantId: 'qa-tenant',
  activeWorkspaceId: 'qa-workspace',
  memberships: ['qa-workspace'],
  correlationId: 'qa-test',
};
const scope = {
  tenantId: context.tenantId,
  workspaceId: context.activeWorkspaceId,
  actorId: context.actorUserId,
};
const env = {
  VERCEL_ENV: 'preview',
  PAYMENT_MODE: 'sandbox',
  LIVE_PAYMENTS_ENABLED: 'false',
  ASSURAPAY_SIMULATED_SETTLEMENT_TENANT: 'qa-tenant',
  ASSURAPAY_SIMULATED_SETTLEMENT_WORKSPACE: 'qa-workspace',
};
const amountMinor = 12345;
async function fixture() {
  const store = new InMemoryTrustStore();
  const external = { submitPayment: vi.fn(), getStatus: vi.fn() };
  const simulator = stagingSettlementSimulator(store, external, () => env);
  const funding = new EscrowFundingAssuranceEngine(store, simulator);
  const commitment = await funding.recordCommitment(context, {
    milestoneId: 'milestone',
    providerKey: SIMULATED_PROVIDER,
    externalCustodyReference: 'qa-funding-01',
    committedAmountMinor: amountMinor,
    currency: 'NGN',
  });
  await withTrustScope(scope, () =>
    funding.confirmCommitment(context, commitment.id),
  );
  const records: Record<string, Record<string, unknown>> = {
    blueprintMilestones: {
      id: 'milestone',
      blueprintId: 'blueprint',
      budgetAmountMinor: amountMinor,
      currency: 'NGN',
    },
    performanceBlueprints: {
      id: 'blueprint',
      contractId: 'agreement',
      contractVersionId: 'document',
    },
    agreements: { id: 'agreement', status: 'EXECUTED' },
    documentVersions: {
      id: 'document',
      contractId: 'agreement',
      status: 'APPROVED',
      contentHash: 'a'.repeat(64),
    },
    signaturePackages: {
      id: 'signature',
      contractId: 'agreement',
      documentVersionId: 'document',
      documentHash: 'a'.repeat(64),
      status: 'COMPLETED',
    },
    agreementExecutionCertificates: {
      id: 'execution',
      packageId: 'signature',
      contractId: 'agreement',
      documentHash: 'a'.repeat(64),
      status: 'VALID',
    },
    releaseRequests: {
      id: 'release',
      milestoneId: 'milestone',
      status: 'CONDITIONS_MET',
      requestedAmountMinor: amountMinor,
      currency: 'NGN',
      financialEntitlementId: 'entitlement',
      invoiceId: 'invoice',
      fundReservationId: 'reservation',
    },
    financialEntitlements: {
      id: 'entitlement',
      milestoneId: 'milestone',
      status: 'CONFIRMED',
      paymentEligibilityId: 'eligibility',
      netPayableAmountMinor: amountMinor,
      currency: 'NGN',
    },
    paymentEligibilities: {
      id: 'eligibility',
      milestoneId: 'milestone',
      eligible: true,
      completionCertificateId: 'certificate',
      paymentTriggerRuleId: 'trigger',
    },
    paymentTriggerRules: {
      id: 'trigger',
      milestoneId: 'milestone',
      status: 'ACTIVE',
      amountMinor,
      currency: 'NGN',
    },
    completionCertificates: {
      id: 'certificate',
      milestoneId: 'milestone',
      status: 'CERTIFIED',
    },
    invoices: {
      id: 'invoice',
      milestoneId: 'milestone',
      status: 'APPROVED',
      financialEntitlementId: 'entitlement',
      amountMinor,
      currency: 'NGN',
    },
    fundReservations: {
      id: 'reservation',
      status: 'RESERVED',
      invoiceId: 'invoice',
      fundingCommitmentId: commitment.id,
      reservedAmountMinor: amountMinor,
    },
    authorizationDecisions: {
      id: 'authorization',
      releaseRequestId: 'release',
      status: 'AUTHORIZED',
      amountMinor,
      currency: 'NGN',
      requiredApprovals: 2,
      requestedBy: 'buyer',
    },
    financialApprovalDecisions: {
      id: 'vote-1',
      authorizationId: 'authorization',
      decision: 'APPROVE',
      approverId: 'independent-finance',
    },
  };
  for (const [collection, record] of Object.entries(records))
    await store.append(collection, { ...record, workspaceId: 'qa-workspace' });
  const engine = new PaymentExecutionEngine(
    store,
    new PerformanceAssuranceGateway(store, simulator),
  );
  const input = {
    releaseRequestId: 'release',
    providerKey: SIMULATED_PROVIDER,
    idempotencyKey: 'qa-instruction',
    beneficiaryReference: 'qa-recipient-01',
    amountMinor,
    currency: 'NGN',
    authorized: true,
  };
  const instruction = await engine.issue(context, input);
  return { store, external, simulator, engine, instruction };
}
describe('staging-only synthetic settlement — no external financial call', () => {
  it('enforces the full gateway, independent votes, simulated settlement, reconciliation and close', async () => {
    const { store, external, engine, instruction } = await fixture();
    await expect(
      withTrustScope(scope, () => engine.submit(context, instruction.id)),
    ).rejects.toThrow('PAYMENT_INDEPENDENT_APPROVAL_REQUIRED');
    await store.append('financialApprovalDecisions', {
      id: 'vote-2',
      workspaceId: 'qa-workspace',
      authorizationId: 'authorization',
      decision: 'APPROVE',
      approverId: 'second-finance',
    });
    const submitted = await withTrustScope(scope, () =>
      engine.submit(context, instruction.id),
    );
    expect(submitted.status).toBe('SUBMITTED');
    expect(submitted.providerReference).toMatch(/^sim_payment_/);
    const settled = await withTrustScope(scope, () =>
      engine.refreshStatus(context, instruction.id),
    );
    expect(settled.status).toBe('SETTLED');
    const ledger = new ReconciliationLedgerEngine(store);
    const reconciliation = await ledger.reconcile(context, {
      paymentInstructionId: instruction.id,
      providerStatementReference: settled.providerReference!,
      providerReportedAmountMinor: amountMinor,
      recordedAmountMinor: amountMinor,
    });
    expect(reconciliation.matched).toBe(true);
    const closure = new FinalSettlementEngine(store);
    const draft = await closure.account(context, {
      milestoneId: 'milestone',
      totalEntitlementAmountMinor: amountMinor,
      totalSettledAmountMinor: amountMinor,
      currency: 'NGN',
    });
    expect(
      (await closure.close(context, { id: draft.id, noOpenDisputes: true }))
        .status,
    ).toBe('CLOSED');
    expect(external.submitPayment).not.toHaveBeenCalled();
    expect(external.getStatus).not.toHaveBeenCalled();
    expect(
      (await store.list<{ eventType: string }>('outboxEvents')).map(
        (e) => e.eventType,
      ),
    ).toContain('FinalSettlementAccountClosed');
  });
  it('refuses outside the allowlisted workspace, production, real references and forged amounts', async () => {
    const { store, external, simulator, instruction } = await fixture();
    const input = {
      workspaceId: 'qa-workspace',
      providerKey: SIMULATED_PROVIDER,
      idempotencyKey: instruction.idempotencyKey,
      beneficiaryReference: 'qa-recipient-01',
      amountMinor,
      currency: 'NGN',
    };
    await expect(simulator.submitPayment(input)).rejects.toThrow(
      'SIMULATED_SETTLEMENT_SCOPE_DENIED',
    );
    await expect(
      withTrustScope({ ...scope, workspaceId: 'other' }, () =>
        simulator.submitPayment(input),
      ),
    ).rejects.toThrow('SIMULATED_SETTLEMENT_SCOPE_DENIED');
    const prod = stagingSettlementSimulator(store, external, () => ({
      ...env,
      VERCEL_ENV: 'production',
    }));
    await expect(
      withTrustScope(scope, () => prod.submitPayment(input)),
    ).rejects.toThrow('SIMULATED_SETTLEMENT_SCOPE_DENIED');
    await expect(
      withTrustScope(scope, () =>
        simulator.submitPayment({
          ...input,
          beneficiaryReference: 'real-bank-recipient',
        }),
      ),
    ).rejects.toThrow('SIMULATED_PAYMENT_INPUT_INVALID');
    await expect(
      withTrustScope(scope, () =>
        simulator.submitPayment({ ...input, amountMinor: 1_000_001 }),
      ),
    ).rejects.toThrow('SIMULATED_PAYMENT_INPUT_INVALID');
    expect(external.submitPayment).not.toHaveBeenCalled();
  });
});
