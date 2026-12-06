import type { TrustPersistence } from '@assurapay/shared';
import type { PaymentProviderGateway, PaymentInstruction } from './index';

type RecordRow = { id: string; workspaceId: string; [field: string]: unknown };

/** Re-read the canonical assurance chain immediately before contacting a financial provider. */
export class PerformanceAssuranceGateway implements PaymentProviderGateway {
  constructor(private readonly store: TrustPersistence, private readonly provider: PaymentProviderGateway) {}

  async submitPayment(input: Parameters<PaymentProviderGateway['submitPayment']>[0]) {
    if (!input.workspaceId) throw new Error('PAYMENT_WORKSPACE_REQUIRED');
    const scoped = async (collection: string) => (await this.store.list<RecordRow>(collection)).filter((row) => row.workspaceId === input.workspaceId);
    const find = async (collection: string, id: unknown) => {
      const row = (await scoped(collection)).find((candidate) => candidate.id === id);
      if (!row) throw new Error('PAYMENT_ASSURANCE_RECORD_REQUIRED');
      return row;
    };
    const instruction = (await this.store.list<PaymentInstruction>('paymentInstructions')).find((row) => row.workspaceId === input.workspaceId && row.idempotencyKey === input.idempotencyKey);
    if (!instruction || instruction.providerKey !== input.providerKey || instruction.beneficiaryReference !== input.beneficiaryReference || instruction.amountMinor !== input.amountMinor || instruction.currency !== input.currency)
      throw new Error('PAYMENT_INSTRUCTION_MISMATCH');
    const release = await find('releaseRequests', instruction.releaseRequestId);
    if (release.status !== 'CONDITIONS_MET' || release.requestedAmountMinor !== input.amountMinor || release.currency !== input.currency) throw new Error('PAYMENT_RELEASE_NOT_READY');
    if ((await scoped('disputeHolds')).some((row) => row.releaseRequestId === release.id && row.active === true)) throw new Error('DISPUTE_HOLD_ACTIVE');
    const entitlement = await find('financialEntitlements', release.financialEntitlementId);
    const eligibility = await find('paymentEligibilities', entitlement.paymentEligibilityId);
    const certificate = await find('completionCertificates', eligibility.completionCertificateId);
    const trigger = await find('paymentTriggerRules', eligibility.paymentTriggerRuleId);
    const invoice = await find('invoices', release.invoiceId);
    const reservation = await find('fundReservations', release.fundReservationId);
    const funding = await find('fundingCommitments', reservation.fundingCommitmentId);
    if (entitlement.status !== 'CONFIRMED' || eligibility.eligible !== true || certificate.status !== 'CERTIFIED' || certificate.revokedAt || invoice.status !== 'APPROVED' || reservation.status !== 'RESERVED' || funding.status !== 'CONFIRMED' || !funding.providerConfirmationReference)
      throw new Error('PAYMENT_ASSURANCE_NOT_SATISFIED');
    if (trigger.status !== 'ACTIVE' || trigger.milestoneId !== release.milestoneId || trigger.currency !== input.currency || Number(trigger.amountMinor) < input.amountMinor)
      throw new Error('PAYMENT_TRIGGER_NOT_SATISFIED');
    if ((await scoped('dependencies')).some((row) => row.milestoneId === release.milestoneId && row.criticality === 'BLOCKING' && row.status !== 'RESOLVED')) throw new Error('PAYMENT_DEPENDENCY_BLOCKED');
    if ([entitlement, eligibility, certificate, invoice, funding].some((row) => row.milestoneId !== release.milestoneId) || invoice.financialEntitlementId !== entitlement.id || reservation.invoiceId !== invoice.id || [entitlement, invoice, funding].some((row) => row.currency !== input.currency) || Number(reservation.reservedAmountMinor) < input.amountMinor)
      throw new Error('PAYMENT_ASSURANCE_CHAIN_MISMATCH');
    const authorizations = (await scoped('authorizationDecisions')).filter((row) => row.releaseRequestId === release.id && row.status === 'AUTHORIZED' && row.amountMinor === input.amountMinor && row.currency === input.currency);
    const votes = await scoped('financialApprovalDecisions');
    if (!authorizations.some((authorization) => {
      const approvers = new Set(votes.filter((vote) => vote.authorizationId === authorization.id && vote.decision === 'APPROVE' && vote.approverId !== authorization.requestedBy).map((vote) => vote.approverId));
      return Number.isInteger(authorization.requiredApprovals) && Number(authorization.requiredApprovals) > 0 && approvers.size >= Number(authorization.requiredApprovals);
    })) throw new Error('PAYMENT_INDEPENDENT_APPROVAL_REQUIRED');
    return this.provider.submitPayment(input);
  }
  getStatus(input: Parameters<PaymentProviderGateway['getStatus']>[0]) { return this.provider.getStatus(input); }
}
