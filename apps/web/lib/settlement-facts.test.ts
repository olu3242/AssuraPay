import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { RequestContext } from '@assurapay/shared';
import { settlementFacts } from './settlement-facts';

const context: RequestContext = { actorUserId: 'finance', sessionId: 'session', tenantId: 'tenant', activeWorkspaceId: 'workspace', memberships: ['workspace'], identityAssuranceLevel: 'IAL1_BASIC', correlationId: 'closure' };
async function fixture() {
  const store = new InMemoryTrustStore();
  await store.append('financialEntitlements', { id: 'entitlement', workspaceId: 'workspace', milestoneId: 'milestone', currency: 'NGN', status: 'CONFIRMED', netPayableAmountMinor: 10000 });
  await store.append('releaseRequests', { id: 'release', workspaceId: 'workspace', milestoneId: 'milestone' });
  await store.append('paymentInstructions', { id: 'payment', workspaceId: 'workspace', releaseRequestId: 'release', currency: 'NGN', amountMinor: 10000, status: 'SETTLED' });
  return store;
}
describe('financial closure uses recorded evidence', () => {
  it('refuses a settled payment without matching reconciliation evidence', async () => {
    await expect(settlementFacts(await fixture(), context, 'milestone', 'NGN')).rejects.toThrow('SETTLEMENT_RECONCILIATION_REQUIRED');
  });
  it('derives totals and refuses to clear an open dispute', async () => {
    const store = await fixture();
    await store.append('reconciliationRecords', { id: 'reconciliation', workspaceId: 'workspace', paymentInstructionId: 'payment', currency: 'NGN', matched: true, providerReportedAmountMinor: 10000, recordedAmountMinor: 10000 });
    await store.append('disputes', { id: 'dispute', workspaceId: 'workspace', releaseRequestId: 'release', status: 'OPEN' });
    await store.append('financialEntitlements', { id: 'other', workspaceId: 'other-workspace', milestoneId: 'milestone', currency: 'NGN', status: 'CONFIRMED', netPayableAmountMinor: 99999 });
    expect(await settlementFacts(store, context, 'milestone', 'NGN')).toMatchObject({ totalEntitlementAmountMinor: 10000, totalSettledAmountMinor: 10000, noOpenDisputes: false });
  });
});
