import { errorResponse, authorizedContextForRoute, treasury, trustStore } from '../../../../../../lib/trust-app';
import { settlementFacts } from '../../../../../../lib/settlement-facts';
import type { FinalSettlementAccount } from '@assurapay/settlement-execution';

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    const account = (await trustStore.list<FinalSettlementAccount>('finalSettlementAccounts')).find((row) => row.workspaceId === context.activeWorkspaceId && row.id === params.id);
    if (!account) throw new Error('SETTLEMENT_ACCOUNT_NOT_FOUND');
    const facts = await settlementFacts(trustStore, context, account.milestoneId, account.currency);
    if (facts.totalEntitlementAmountMinor !== account.totalEntitlementAmountMinor || facts.totalSettledAmountMinor !== account.totalSettledAmountMinor) throw new Error('SETTLEMENT_TOTALS_CHANGED');
    return Response.json(await treasury.closure.close(context, { id: account.id, noOpenDisputes: facts.noOpenDisputes }));
  } catch (error) { return errorResponse(error); }
}
