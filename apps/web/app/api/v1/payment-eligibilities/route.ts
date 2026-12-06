import { authorizedContextForRoute, errorResponse, readiness, settlement, trustStore } from '../../../../lib/trust-app';
import { performanceFacts } from '../../../../lib/performance-facts';
export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request); const body = await request.json();
    const facts = await performanceFacts(trustStore, context, body.paymentTriggerRuleId, body.completionCertificateId);
    if (facts.rule.milestoneId !== body.milestoneId || !facts.certificate) throw new Error('CERTIFIED_MILESTONE_REQUIRED');
    const trigger = await readiness.paymentTriggers.evaluate(context, body.paymentTriggerRuleId, facts.evidence);
    return Response.json(await settlement.eligibility.assess(context, { milestoneId: body.milestoneId, completionCertificateId: facts.certificate.id, certificateStatus: 'CERTIFIED', paymentTriggerRuleId: body.paymentTriggerRuleId, triggerEligible: trigger.eligible, triggerBlockers: trigger.blockers }), { status: 201 });
  } catch (error) { return errorResponse(error); }
}
