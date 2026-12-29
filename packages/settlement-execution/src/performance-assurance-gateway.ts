import type { TrustPersistence } from '@assurapay/shared';
import type { PaymentProviderGateway, PaymentInstruction } from './index';

type RecordRow = { id: string; workspaceId: string; [field: string]: unknown };

/** Re-read the canonical assurance chain immediately before contacting a financial provider. */
export class PerformanceAssuranceGateway implements PaymentProviderGateway {
  constructor(private readonly store: TrustPersistence, private readonly provider: PaymentProviderGateway) {}

  async submitPayment(input: Parameters<PaymentProviderGateway['submitPayment']>[0]) {
    if (!input.workspaceId) throw new Error('PAYMENT_WORKSPACE_REQUIRED');
    const validAmount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
    if (!validAmount(input.amountMinor)) throw new Error('PAYMENT_AMOUNT_INVALID');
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
    const milestone = await find('blueprintMilestones', release.milestoneId);
    const blueprint = await find('performanceBlueprints', milestone.blueprintId);
    const agreement = await find('agreements', blueprint.contractId);
    // Engine 16 versions cite an execution certificate. Historical blueprints may
    // cite the signed Engine 12 document directly; both paths must reach the same
    // immutable document hash and completed signature package.
    const version = (await scoped('contractVersionsV2')).find(row => row.id === blueprint.contractVersionId);
    const documents = await scoped('documentVersions');
    const directDocument = version ? undefined : documents.find(row => row.id === blueprint.contractVersionId);
    const execution = (await scoped('agreementExecutionCertificates')).find(row => row.contractId === agreement.id && row.status === 'VALID' && (version ? row.id === version.executionCertificateId && row.documentHash === version.documentHash : directDocument && row.documentHash === directDocument.contentHash));
    if (!execution || (version && (version.contractId !== agreement.id || !['ACTIVE', 'SUPERSEDED'].includes(String(version.status))))) throw new Error('PAYMENT_EXECUTED_AGREEMENT_REQUIRED');
    const signature = await find('signaturePackages', execution.packageId);
    const document = documents.find(row => row.id === signature.documentVersionId);
    if (!document || (directDocument && document.id !== directDocument.id) || !/^[a-f0-9]{64}$/i.test(String(document.contentHash ?? '')) || document.contractId !== agreement.id || document.contentHash !== execution.documentHash || !['APPROVED', 'EXECUTED'].includes(String(document.status))) throw new Error('PAYMENT_EXECUTED_AGREEMENT_REQUIRED');
    if (signature.status !== 'COMPLETED' || signature.contractId !== agreement.id || signature.documentVersionId !== document.id || signature.documentHash !== document.contentHash)
      throw new Error('PAYMENT_EXECUTED_AGREEMENT_REQUIRED');
    if (!validAmount(milestone.budgetAmountMinor) || milestone.currency !== input.currency) throw new Error('PAYMENT_MILESTONE_BUDGET_INVALID');
    const otherInstructions = (await this.store.list<PaymentInstruction>('paymentInstructions')).filter(row => row.workspaceId === input.workspaceId && row.releaseRequestId === release.id && row.id !== instruction.id && !['FAILED', 'REVERSED'].includes(row.status));
    let instructed = input.amountMinor;
    for (const row of otherInstructions) {
      if (!validAmount(row.amountMinor) || !Number.isSafeInteger(instructed + row.amountMinor)) throw new Error('PAYMENT_AMOUNT_INVALID');
      instructed += row.amountMinor;
    }
    if (instructed > Number(release.requestedAmountMinor)) throw new Error('PAYMENT_RELEASE_AMOUNT_EXCEEDED');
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
    if (![entitlement.netPayableAmountMinor, invoice.amountMinor, reservation.reservedAmountMinor, funding.committedAmountMinor, trigger.amountMinor].every(validAmount))
      throw new Error('PAYMENT_AMOUNT_INVALID');
    if (input.amountMinor > Number(entitlement.netPayableAmountMinor) || input.amountMinor > Number(invoice.amountMinor))
      throw new Error('PAYMENT_ENTITLEMENT_EXCEEDED');
    if (funding.providerKey !== input.providerKey || Number(funding.committedAmountMinor) < input.amountMinor)
      throw new Error('PAYMENT_FUNDING_MISMATCH');
    const liveReleases = (await scoped('releaseRequests')).filter(row => row.financialEntitlementId === entitlement.id && row.status !== 'CANCELLED');
    let committed = 0;
    for (const row of liveReleases) {
      if (!validAmount(row.requestedAmountMinor) || !Number.isSafeInteger(committed + row.requestedAmountMinor)) throw new Error('PAYMENT_AMOUNT_INVALID');
      committed += row.requestedAmountMinor;
    }
    if (committed > Number(entitlement.netPayableAmountMinor)) throw new Error('PAYMENT_ENTITLEMENT_EXCEEDED');
    const invoiceReleases = (await scoped('releaseRequests')).filter(row => row.invoiceId === invoice.id && row.status !== 'CANCELLED');
    let invoiceClaimed = 0;
    for (const row of invoiceReleases) {
      if (!validAmount(row.requestedAmountMinor) || !Number.isSafeInteger(invoiceClaimed + row.requestedAmountMinor)) throw new Error('PAYMENT_AMOUNT_INVALID');
      invoiceClaimed += row.requestedAmountMinor;
    }
    if (invoiceClaimed > Number(invoice.amountMinor)) throw new Error('PAYMENT_INVOICE_EXCEEDED');
    const milestoneReleases = (await scoped('releaseRequests')).filter(row => row.milestoneId === release.milestoneId && row.status !== 'CANCELLED');
    let milestoneClaimed = 0;
    for (const row of milestoneReleases) {
      if (!validAmount(row.requestedAmountMinor) || !Number.isSafeInteger(milestoneClaimed + row.requestedAmountMinor)) throw new Error('PAYMENT_AMOUNT_INVALID');
      milestoneClaimed += row.requestedAmountMinor;
    }
    if (milestoneClaimed > Number(milestone.budgetAmountMinor) || committed > Number(trigger.amountMinor)) throw new Error('PAYMENT_CONTRACT_LIMIT_EXCEEDED');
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
    return this.provider.submitPayment({ ...input, providerReferenceScheme: instruction.providerReferenceScheme ?? 'legacy-v0' });
  }
  getStatus(input: Parameters<PaymentProviderGateway['getStatus']>[0]) { return this.provider.getStatus(input); }
}
