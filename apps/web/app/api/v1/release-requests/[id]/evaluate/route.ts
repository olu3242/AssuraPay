import { authorizedContextForRoute, errorResponse, readiness, settlement, trustStore } from '../../../../../../lib/trust-app';
import { performanceFacts } from '../../../../../../lib/performance-facts';
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const context = await authorizedContextForRoute(request);
    const releases = await trustStore.list<{id:string;workspaceId:string;financialEntitlementId:string}>('releaseRequests');
    const release = releases.find((row) => row.id === params.id && row.workspaceId === context.activeWorkspaceId);
    const entitlement = (await trustStore.list<{id:string;workspaceId:string;paymentEligibilityId:string}>('financialEntitlements')).find((row) => row.id === release?.financialEntitlementId && row.workspaceId === context.activeWorkspaceId);
    const eligibility = (await trustStore.list<{id:string;workspaceId:string;paymentTriggerRuleId:string;completionCertificateId:string}>('paymentEligibilities')).find((row) => row.id === entitlement?.paymentEligibilityId && row.workspaceId === context.activeWorkspaceId);
    if (!eligibility) throw new Error('PAYMENT_ELIGIBILITY_REQUIRED');
    const facts = await performanceFacts(trustStore, context, eligibility.paymentTriggerRuleId, eligibility.completionCertificateId);
    const trigger = await readiness.paymentTriggers.evaluate(context, eligibility.paymentTriggerRuleId, facts.evidence);
    return Response.json(await settlement.release.evaluate(context, { id: params.id, paymentEligible: Boolean(facts.certificate) && trigger.eligible }));
  } catch (error) { return errorResponse(error); }
}
