import { readCollection } from '../../../../lib/financial-reads';
import { errorResponse, authorizedContextForRoute, treasury, trustStore } from '../../../../lib/trust-app';
import { settlementFacts } from '../../../../lib/settlement-facts';

export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    const body = await request.json();
    if (typeof body.milestoneId !== 'string' || typeof body.currency !== 'string') throw new Error('SETTLEMENT_REFERENCE_REQUIRED');
    const facts = await settlementFacts(trustStore, context, body.milestoneId, body.currency);
    return Response.json(await treasury.closure.account(context, {
      milestoneId: facts.milestoneId, currency: facts.currency,
      totalEntitlementAmountMinor: facts.totalEntitlementAmountMinor,
      totalSettledAmountMinor: facts.totalSettledAmountMinor,
    }), { status: 201 });
  } catch (error) { return errorResponse(error); }
}

/**
 * Per-milestone settlement totals and whether the account is closed.
 *
 * Workspace-scoped and paged (`?limit=`, `?cursor=`). `lib/financial-reads.ts` explains why
 * pagination bounds the response rather than the query, and why no figure here is derived from
 * anything but rows.
 */
export async function GET(request: Request) {
  try {
    return Response.json(
      await readCollection(await authorizedContextForRoute(request), 'finalSettlementAccounts', request.url),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
