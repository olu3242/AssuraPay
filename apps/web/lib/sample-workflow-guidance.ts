import type { ProofCheck } from './delivery-proof-preview';

export type GuidanceOwner =
  'Buyers' | 'Sellers' | 'Enterprises' | 'Finance Teams' | 'Institutions';

export type SampleWorkflowGuidance = {
  stage:
    | 'terms'
    | 'evidence'
    | 'exceptions'
    | 'review'
    | 'authorize'
    | 'settle'
    | 'complete';
  title: string;
  explanation: string;
  owner: GuidanceOwner | null;
  blockers: string[];
};

/** Advisory only. Derive the next step from the exact sandbox state and never mutate it. */
export function sampleWorkflowGuidance(input: {
  terms: boolean;
  evidence: boolean;
  evaluation: { passes: boolean; checks: ProofCheck[] };
  reviewed: readonly boolean[];
  accepted: boolean;
  authorized: boolean;
  settled: boolean;
}): SampleWorkflowGuidance {
  if (!input.terms)
    return {
      stage: 'terms',
      title: 'Lock the agreed terms',
      explanation:
        'Confirm the scope, acceptance conditions and tracking requirement before collecting evidence.',
      owner: 'Enterprises',
      blockers: [],
    };
  if (!input.evidence)
    return {
      stage: 'evidence',
      title: 'Capture delivery evidence',
      explanation:
        'The seller must provide the required sample location, time, photo, packing slip and any required tracking.',
      owner: 'Sellers',
      blockers: [],
    };
  if (!input.evaluation.passes)
    return {
      stage: 'exceptions',
      title: 'Resolve delivery exceptions',
      explanation:
        'Required checks failed. Correct the evidence before buyer acceptance or payment authorization.',
      owner: 'Sellers',
      blockers: input.evaluation.checks
        .filter((check) => check.status === 'FAIL')
        .map((check) => check.label),
    };
  if (!input.accepted) {
    const remaining = input.reviewed.filter((value) => !value).length;
    return {
      stage: 'review',
      title: 'Review and accept the delivery',
      explanation: remaining
        ? `${remaining} acceptance item${remaining === 1 ? '' : 's'} still need human review. Passing automated checks is not acceptance.`
        : 'All checklist items are selected. An authorized buyer must explicitly accept the delivery.',
      owner: 'Buyers',
      blockers: [],
    };
  }
  if (!input.authorized)
    return {
      stage: 'authorize',
      title: 'Request independent authorization',
      explanation:
        'Sample delivery is accepted and eligible. Finance must separately authorize the release; acceptance alone does not move money.',
      owner: 'Finance Teams',
      blockers: [],
    };
  if (!input.settled)
    return {
      stage: 'settle',
      title: 'Review the external release',
      explanation:
        'Sample authorization is recorded. The external provider view can simulate settlement; real funding and provider checks are separate.',
      owner: 'Institutions',
      blockers: [],
    };
  return {
    stage: 'complete',
    title: 'Review the completed sample audit',
    explanation:
      'The simulated workflow has completed. The browser-local audit records each action. No real funds moved.',
    owner: 'Institutions',
    blockers: [],
  };
}
