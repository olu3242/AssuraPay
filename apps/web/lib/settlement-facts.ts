import { requireActiveWorkspace, type RequestContext, type TrustPersistence } from '@assurapay/shared';

type Row = { id: string; workspaceId: string; [key: string]: unknown };

/** Financial closure uses confirmed obligations and reconciled provider outcomes. */
export async function settlementFacts(store: TrustPersistence, context: RequestContext, milestoneId: string, currency: string) {
  requireActiveWorkspace(context);
  const rows = async (name: string) => (await store.list<Row>(name)).filter((row) => row.workspaceId === context.activeWorkspaceId);
  const entitlements = (await rows('financialEntitlements')).filter((row) => row.milestoneId === milestoneId && row.currency === currency && row.status === 'CONFIRMED');
  const releases = (await rows('releaseRequests')).filter((row) => row.milestoneId === milestoneId);
  const releaseIds = new Set(releases.map((row) => row.id));
  const payments = (await rows('paymentInstructions')).filter((row) => releaseIds.has(String(row.releaseRequestId)) && row.currency === currency);
  const reconciliations = await rows('reconciliationRecords');
  const sum = (values: unknown[]) => values.reduce<number>((total, value) => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(total + value)) throw new Error('SETTLEMENT_TOTAL_INVALID');
    return total + value;
  }, 0);
  const totalEntitlementAmountMinor = sum(entitlements.map((row) => row.netPayableAmountMinor));
  const settled = payments.filter((payment) => payment.status === 'SETTLED');
  if (settled.some((payment) => !reconciliations.some((record) => record.paymentInstructionId === payment.id && record.currency === currency && record.matched === true && record.providerReportedAmountMinor === payment.amountMinor && record.recordedAmountMinor === payment.amountMinor))) throw new Error('SETTLEMENT_RECONCILIATION_REQUIRED');
  const totalSettledAmountMinor = sum(settled.map((row) => row.amountMinor));
  const noOpenDisputes = !(await rows('disputes')).some((row) => releaseIds.has(String(row.releaseRequestId)) && row.status !== 'CLOSED') && !(await rows('disputeHolds')).some((row) => releaseIds.has(String(row.releaseRequestId)) && row.active === true);
  if (payments.some((row) => ['DRAFT', 'SUBMITTED'].includes(String(row.status)))) throw new Error('SETTLEMENT_PAYMENTS_UNRESOLVED');
  return { milestoneId, currency, totalEntitlementAmountMinor, totalSettledAmountMinor, noOpenDisputes };
}
