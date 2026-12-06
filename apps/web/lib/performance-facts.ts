import type { TrustPersistence, RequestContext } from '@assurapay/shared';

type Row = { id: string; workspaceId: string; [field: string]: unknown };
/** Facts used to evaluate a trigger come from governed records, not browser attestations. */
export async function performanceFacts(store: TrustPersistence, context: RequestContext, ruleId: string, certificateId?: string) {
  const rows = async (name: string) => (await store.list<Row>(name)).filter((row) => row.workspaceId === context.activeWorkspaceId);
  const rule = (await rows('paymentTriggerRules')).find((row) => row.id === ruleId);
  if (!rule) throw new Error('PAYMENT_TRIGGER_NOT_FOUND');
  const certificates = (await rows('completionCertificates')).filter((row) => row.milestoneId === rule.milestoneId && (!certificateId || row.id === certificateId));
  const certificate = certificates.find((row) => row.status === 'CERTIFIED' && !row.revokedAt);
  const tests = (await rows('validationTests')).filter((row) => certificate && row.workItemId === certificate.workItemId).sort((left, right) => String(right.testedAt).localeCompare(String(left.testedAt)));
  const evidence = await rows('evidencePackages');
  const latest = new Map<string, Row>();
  for (const test of tests) if (!latest.has(String(test.acceptanceCriterionId))) latest.set(String(test.acceptanceCriterionId), test);
  const acceptedCriterionIds = [...latest.values()].filter((test) => ['PASS', 'CONDITIONAL_PASS', 'WAIVED'].includes(String(test.result)) && evidence.some((record) => record.id === test.evidencePackageId && record.status === 'VERIFIED' && record.workItemId === test.workItemId)).map((test) => String(test.acceptanceCriterionId));
  const dodPublished = (await rows('dodPackages')).some((record) => record.id === rule.requiredDodPackageId && record.milestoneId === rule.milestoneId && record.status === 'PUBLISHED');
  const blockingDependencyCount = (await rows('dependencies')).filter((row) => row.milestoneId === rule.milestoneId && row.criticality === 'BLOCKING' && row.status !== 'RESOLVED').length;
  return { rule, certificate, evidence: { acceptedCriterionIds, dodPublished, blockingDependencyCount } };
}
