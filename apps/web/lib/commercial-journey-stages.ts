import type { RecordTypeId } from './record-reads';

/** A projection of authoritative records, not a second execution state machine. */
export const JOURNEY_STAGES = [
  {
    title: 'Agreement & terms',
    detail: 'Draft, agree and lock the commercial terms.',
    types: ['contracts'],
    href: '/contracts',
    tools: 'Open agreements',
  },
  {
    title: 'Plan & acceptance criteria',
    detail: 'Define milestones, deliverables and what counts as done.',
    types: [
      'performance-blueprints',
      'milestones',
      'definition-of-done-packages',
    ],
    href: '/performance-blueprint',
    tools: 'Open performance planning',
  },
  {
    title: 'Delivery & evidence',
    detail:
      'Submit proof, review required photos, location or tracking references, and validate work against the agreed criteria.',
    types: ['execution-workspaces'],
    href: '/execution-orchestration',
    tools: 'Open delivery tools',
  },
  {
    title: 'Acceptance & certification',
    detail:
      'Independent acceptance, quality checks and completion certification.',
    types: ['completion-certificates'],
    href: '/completion-assurance',
    tools: 'Open completion assurance',
  },
  {
    title: 'Payment eligibility & funding',
    detail:
      'Assess eligibility, confirm entitlement, invoice and external funding.',
    types: [
      'payment-eligibility',
      'financial-entitlements',
      'invoices',
      'funding-commitments',
      'fund-reservations',
    ],
    href: '/settlement-assurance',
    tools: 'Open financial assurance',
  },
  {
    title: 'Authorization & external release',
    detail:
      'Evaluate release, enforce independent approvals and submit an instruction to an external provider.',
    types: ['release-requests', 'payment-instructions'],
    href: '/settlement-execution',
    tools: 'Open settlement execution',
  },
  {
    title: 'Reconciliation, exceptions & audit',
    detail:
      'Reconcile provider outcomes, resolve disputes and inspect the immutable record history.',
    types: [
      'reconciliation-records',
      'ledger-entries',
      'final-settlement-accounts',
      'disputes',
    ],
    href: '/settlement-execution',
    tools: 'Open settlement records',
  },
] as const satisfies readonly {
  title: string;
  detail: string;
  types: readonly RecordTypeId[];
  href: string;
  tools: string;
}[];

import type { LifecycleAction } from './lifecycle-actions';
import type { CommercialJourney } from './commercial-journey';

const referenceTypes: Readonly<Record<string, RecordTypeId>> = {
  contractId: 'contracts',
  blueprintId: 'performance-blueprints',
  milestoneId: 'milestones',
  requiredDodPackageId: 'definition-of-done-packages',
  executionWorkspaceId: 'execution-workspaces',
  completionCertificateId: 'completion-certificates',
  paymentEligibilityId: 'payment-eligibility',
  financialEntitlementId: 'financial-entitlements',
  invoiceId: 'invoices',
  fundingCommitmentId: 'funding-commitments',
  fundReservationId: 'fund-reservations',
  releaseRequestId: 'release-requests',
  paymentInstructionId: 'payment-instructions',
  finalSettlementAccountId: 'final-settlement-accounts',
};

/** Suggestions only. Never auto-select a financial record or guess a generic id's type. */
export function journeyReferenceOptions(
  journey: CommercialJourney,
  action: LifecycleAction,
  field: string,
) {
  const type =
    field === 'id' ? action.path.split('/')[3] : referenceTypes[field];
  return journey.types.find((item) => item.type === type)?.records ?? [];
}
