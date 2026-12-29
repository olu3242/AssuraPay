export type LifecycleStage =
  | 'agreements'
  | 'planning'
  | 'delivery'
  | 'completion'
  | 'settlement'
  | 'finance'
  | 'providers';
export type ActionField = {
  key: string;
  label: string;
  kind:
    | 'text'
    | 'long'
    | 'number'
    | 'date'
    | 'boolean'
    | 'select'
    | 'list'
    | 'rows'
    | 'object';
  required?: boolean;
  options?: string[];
  fields?: ActionField[];
  initial?: string | number | boolean;
};
export type LifecycleAction = {
  id: string;
  stage: LifecycleStage;
  title: string;
  path: string;
  fields: ActionField[];
  financial?: boolean;
};
const t = (key: string, label: string, required = true): ActionField => ({
  key,
  label,
  kind: 'text',
  required,
});
const n = (key: string, label: string, initial?: number): ActionField => ({
  key,
  label,
  kind: 'number',
  required: true,
  initial,
});
const b = (key: string, label: string): ActionField => ({
  key,
  label,
  kind: 'boolean',
});
const l = (key: string, label: string, required = true): ActionField => ({
  key,
  label,
  kind: 'list',
  required,
});
const s = (key: string, label: string, options: string[]): ActionField => ({
  key,
  label,
  kind: 'select',
  required: true,
  options,
});
const rows = (
  key: string,
  label: string,
  fields: ActionField[],
): ActionField => ({ key, label, kind: 'rows', required: true, fields });
const id = () => t('id', 'Record reference');
const milestone = () => t('milestoneId', 'Milestone reference');
const currency = (): ActionField => ({
  ...t('currency', 'Currency'),
  initial: 'NGN',
});
const date = (key: string, label: string): ActionField => ({
  key,
  label,
  kind: 'date',
  required: true,
});
const action = (
  id: string,
  stage: LifecycleStage,
  title: string,
  path: string,
  fields: ActionField[],
  financial = false,
): LifecycleAction => ({
  id,
  stage,
  title,
  path: '/api/v1/' + path,
  fields,
  financial,
});

/** Each form calls one canonical route. The browser never decides eligibility, certification or authority. */
export const LIFECYCLE_ACTIONS: readonly LifecycleAction[] = [
  action('create-contract', 'agreements', 'Create an agreement', 'contracts', [
    t('contractNumber', 'Agreement number'),
    t('title', 'Agreement title'),
    t('contractType', 'Agreement type'),
  ]),
  action(
    'template',
    'agreements',
    'Create a document template',
    'contract-templates/versions',
    [
      t('templateKey', 'Template name'),
      { ...t('content', 'Template content'), kind: 'long' },
      rows('variableSchema', 'Template variables', [
        t('key', 'Variable name'),
        b('required', 'Required'),
      ]),
    ],
  ),
  action(
    'publish-template',
    'agreements',
    'Publish a template',
    'contract-templates/versions/[id]/publish',
    [id()],
  ),
  action(
    'draft',
    'agreements',
    'Draft an agreement document',
    'contract-drafts',
    [
      t('contractId', 'Agreement reference'),
      t('templateVersionId', 'Published template reference'),
      t('contentReference', 'Document reference'),
      { ...t('content', 'Document text'), kind: 'long' },
    ],
  ),
  action(
    'submit-draft',
    'agreements',
    'Submit a draft for review',
    'contract-drafts/[id]/submit',
    [id()],
  ),
  action(
    'approval-policy',
    'agreements',
    'Define an approval policy',
    'approval-policies',
    [
      rows('steps', 'Approval steps', [
        t('role', 'Required role'),
        s('minimumAssurance', 'Identity assurance', [
          'IAL1_BASIC',
          'IAL2_VERIFIED',
          'IAL3_HIGH_ASSURANCE',
        ]),
      ]),
    ],
  ),
  action(
    'request-approval',
    'agreements',
    'Request agreement approval',
    'approval-requests',
    [
      t('contractId', 'Agreement reference'),
      t('documentVersionId', 'Document version reference'),
      t('policyId', 'Approval policy reference'),
    ],
  ),
  action(
    'decide-agreement',
    'agreements',
    'Decide an agreement approval',
    'approval-requests/[id]/decisions',
    [
      id(),
      s('decision', 'Decision', ['APPROVE', 'REJECT']),
      l('conditions', 'Conditions, one per line', false),
    ],
  ),
  action(
    'import-executed',
    'agreements',
    'Register an executed document',
    'contract-versions',
    [
      t('contractId', 'Agreement reference'),
      t('documentReference', 'Signed document reference'),
      t('documentHash', 'Document SHA-256'),
      t('executionCertificateId', 'Execution certificate reference'),
    ],
  ),
  action(
    'create-blueprint',
    'planning',
    'Create a delivery plan',
    'performance-blueprints',
    [
      t('contractId', 'Agreement reference'),
      t('contractVersionId', 'Executed version reference'),
      t(
        'agreementIntelligenceVersionId',
        'Published agreement analysis reference',
      ),
    ],
  ),
  action('scope', 'planning', 'Define scope', 'scope-items', [
    t('blueprintId', 'Delivery plan reference'),
    s('kind', 'Scope classification', ['INCLUDED', 'EXCLUDED']),
    t('description', 'Scope description'),
    l('assumptions', 'Assumptions', false),
    l('constraints', 'Constraints', false),
    t('ownerId', 'Responsible person reference'),
  ]),
  action(
    'confirm-scope',
    'planning',
    'Confirm scope',
    'scope-items/[id]/confirm',
    [id()],
  ),
  action('deliverable', 'planning', 'Define a deliverable', 'deliverables', [
    t('blueprintId', 'Delivery plan reference'),
    t('scopeItemId', 'Scope reference'),
    t('title', 'Deliverable'),
    n('quantity', 'Quantity', 1),
    t('unit', 'Unit'),
    t('qualityStandard', 'Quality standard'),
    t('ownerId', 'Responsible person reference'),
    date('dueDate', 'Due date'),
    l('acceptanceCriteria', 'Acceptance criteria'),
    l('evidenceRequirements', 'Required evidence'),
  ]),
  action(
    'confirm-deliverable',
    'planning',
    'Confirm a deliverable',
    'deliverables/[id]/confirm',
    [id()],
  ),
  action(
    'milestone',
    'planning',
    'Schedule a milestone',
    'blueprint-milestones',
    [
      t('blueprintId', 'Delivery plan reference'),
      t('title', 'Milestone'),
      l('deliverableIds', 'Deliverable references'),
      date('startDate', 'Start date'),
      date('dueDate', 'Due date'),
      n('budgetAmountMinor', 'Budget in kobo'),
      currency(),
      n('valueAllocationPercent', 'Value allocation percent'),
    ],
  ),
  action(
    'completion-rules',
    'planning',
    'Define completion rules',
    'definition-of-done-packages',
    [
      milestone(),
      l('deliverableGateIds', 'Deliverable references'),
      rows('criteria', 'Completion criteria', [
        t('key', 'Criterion name'),
        t('description', 'Criterion description'),
        b('mandatory', 'Mandatory'),
        s('evaluationType', 'Evaluation method', ['MANUAL', 'AUTOMATED']),
      ]),
      l('evidenceRequirements', 'Evidence requirements'),
      b('qualityGate', 'Require quality gate'),
      b('complianceGate', 'Require compliance gate'),
      b('riskGate', 'Require risk gate'),
      b('paymentGate', 'Require payment gate'),
    ],
  ),
  action(
    'publish-rules',
    'planning',
    'Publish completion rules',
    'definition-of-done-packages/[id]/publish',
    [id()],
  ),
  action(
    'activate-plan',
    'planning',
    'Activate the delivery plan',
    'performance-blueprints/[id]/activate',
    [id()],
  ),
  action(
    'acceptance-criterion',
    'planning',
    'Define an acceptance criterion',
    'acceptance-criteria',
    [
      t('deliverableId', 'Deliverable reference'),
      t('description', 'Acceptance criterion'),
      t('testMethod', 'Test method'),
      t('metric', 'Measured value'),
      {
        key: 'tolerance',
        label: 'Tolerance',
        kind: 'object',
        fields: [
          s('operator', 'Comparison', ['LTE', 'GTE', 'EQ']),
          n('target', 'Target'),
          t('unit', 'Unit'),
        ],
      },
      t('validatorRole', 'Validator role'),
      b('retestAllowed', 'Allow retesting'),
      n('maxRetests', 'Maximum retests', 0),
    ],
  ),
  action(
    'confirm-criterion',
    'planning',
    'Confirm an acceptance criterion',
    'acceptance-criteria/[id]/confirm',
    [id()],
  ),
  action(
    'dependency',
    'planning',
    'Record a delivery dependency',
    'dependencies',
    [
      milestone(),
      s('kind', 'Dependency type', [
        'INTERNAL',
        'EXTERNAL',
        'VENDOR',
        'CUSTOMER',
        'REGULATORY',
        'FUNDING',
      ]),
      t('description', 'Dependency'),
      t('ownerId', 'Responsible person reference'),
      date('dueDate', 'Due date'),
      s('criticality', 'Criticality', ['LOW', 'MEDIUM', 'HIGH', 'BLOCKING']),
    ],
  ),
  action(
    'resolve-dependency',
    'planning',
    'Resolve a dependency',
    'dependencies/[id]/resolve',
    [id()],
  ),
  action(
    'payment-trigger',
    'planning',
    'Define a payment trigger',
    'payment-trigger-rules',
    [
      milestone(),
      t('name', 'Trigger name'),
      s('ruleType', 'Condition', [
        'MILESTONE_COMPLETION',
        'DOD_PUBLISHED',
        'ACCEPTANCE_PASSED',
        'HYBRID',
      ]),
      t('requiredDodPackageId', 'Completion-rule reference', false),
      l(
        'requiredAcceptanceCriterionIds',
        'Required acceptance criterion references',
        false,
      ),
      n('amountMinor', 'Trigger amount in kobo'),
      currency(),
    ],
  ),
  action(
    'activate-trigger',
    'planning',
    'Activate a payment trigger',
    'payment-trigger-rules/[id]/activate',
    [id()],
  ),
  action(
    'open-execution',
    'delivery',
    'Open delivery execution',
    'execution-workspaces',
    [t('blueprintId', 'Delivery plan reference'), milestone()],
  ),
  action(
    'activate-execution',
    'delivery',
    'Activate delivery execution',
    'execution-workspaces/[id]/activate',
    [id()],
  ),
  action('assign-work', 'delivery', 'Assign work', 'work-items', [
    t('executionWorkspaceId', 'Delivery execution reference'),
    t('deliverableId', 'Deliverable reference'),
    t('title', 'Work item'),
    t('assigneeId', 'Assignee reference'),
  ]),
  action(
    'transition-work',
    'delivery',
    'Update work status',
    'work-items/[id]/transition',
    [
      id(),
      s('to', 'New status', [
        'IN_PROGRESS',
        'SUBMITTED',
        'BLOCKED',
        'COMPLETED',
      ]),
      t('reason', 'Reason', false),
    ],
  ),
  action(
    'require-evidence',
    'delivery',
    'Request evidence',
    'evidence-requirements',
    [
      t('deliverableId', 'Deliverable reference'),
      t('kind', 'Evidence type'),
      t('description', 'Evidence description'),
      b('mandatory', 'Mandatory'),
    ],
  ),
  action(
    'submit-evidence',
    'delivery',
    'Submit evidence',
    'evidence-packages',
    [
      t('workItemId', 'Work item reference'),
      t('deliverableId', 'Deliverable reference'),
      rows('files', 'Evidence documents', [
        t('requirementId', 'Evidence requirement reference'),
        t('reference', 'Secure document reference'),
        t('hash', 'SHA-256 fingerprint (64 hexadecimal characters)'),
        t('mimeType', 'Document media type'),
      ]),
    ],
  ),
  action(
    'verify-evidence',
    'delivery',
    'Review submitted evidence',
    'evidence-packages/[id]/verify',
    [
      id(),
      s('decision', 'Decision', ['VERIFIED', 'REJECTED']),
      t('notes', 'Review notes'),
    ],
  ),
  action(
    'validate-work',
    'delivery',
    'Record an acceptance test',
    'validation-tests',
    [
      t('workItemId', 'Work item reference'),
      t('acceptanceCriterionId', 'Acceptance criterion reference'),
      s('method', 'Method', ['MANUAL', 'AUTOMATED']),
      s('result', 'Result', ['PASS', 'FAIL']),
      t('notes', 'Test evidence and findings'),
      t('evidencePackageId', 'Evidence package reference'),
    ],
  ),
  action(
    'submit-execution',
    'delivery',
    'Submit delivery for acceptance',
    'execution-workspaces/[id]/submit',
    [id()],
  ),
  action(
    'quality-plan',
    'delivery',
    'Define the quality plan',
    'quality-plans',
    [
      t('executionWorkspaceId', 'Delivery execution reference'),
      l('standards', 'Quality standards'),
      t('inspectionFrequency', 'Inspection frequency'),
    ],
  ),
  action(
    'quality-gate',
    'delivery',
    'Evaluate the quality gate',
    'quality-gate-evaluations',
    [t('workItemId', 'Work item reference')],
  ),
  action('progress', 'delivery', 'Record progress', 'progress-records', [
    t('workItemId', 'Work item reference'),
    s('stage', 'Progress basis', [
      'DECLARED',
      'EVIDENCED',
      'VALIDATED',
      'ACCEPTED',
      'FINANCIALLY_EARNED',
    ]),
    n('percentComplete', 'Percent complete'),
    n('earnedValueAmountMinor', 'Earned value in kobo', 0),
  ]),
  action('inspection', 'completion', 'Schedule an inspection', 'inspections', [
    t('workItemId', 'Work item reference'),
    date('scheduledFor', 'Inspection date'),
    rows('checklist', 'Inspection checklist', [
      t('item', 'Check'),
      b('required', 'Required'),
    ]),
  ]),
  action(
    'inspect',
    'completion',
    'Record inspection findings',
    'inspections/[id]/complete',
    [
      id(),
      rows('findings', 'Findings', [
        t('checklistItem', 'Checklist item'),
        s('result', 'Result', ['PASS', 'FAIL']),
        t('notes', 'Findings'),
      ]),
    ],
  ),
  action(
    'accept-work',
    'completion',
    'Record an acceptance decision',
    'acceptance-decisions',
    [
      t('workItemId', 'Work item reference'),
      s('decision', 'Decision', ['FULL', 'PARTIAL', 'REJECT']),
      t('rationale', 'Decision rationale'),
    ],
  ),
  action(
    'certify',
    'completion',
    'Certify completed work',
    'completion-certificates',
    [
      t('workItemId', 'Work item reference'),
      milestone(),
      t('acceptanceDecisionId', 'Acceptance decision reference'),
      b('qualityGatePassed', 'I confirm the recorded quality gate passed'),
      b('inspectionPassed', 'I confirm the recorded inspection passed'),
      n('openBlockingIssueCount', 'Open blocking issues'),
    ],
  ),
  action('issue', 'completion', 'Raise a blocking issue', 'issues', [
    t('workItemId', 'Work item reference'),
    s('kind', 'Type', ['ISSUE', 'RISK']),
    s('severity', 'Severity', ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    t('description', 'Issue description'),
  ]),
  action(
    'corrective-action',
    'completion',
    'Plan corrective action',
    'corrective-action-plans',
    [
      t('issueId', 'Issue reference'),
      t('actionPlan', 'Corrective action'),
      t('ownerId', 'Responsible person reference'),
      date('dueDate', 'Due date'),
    ],
  ),
  action(
    'complete-corrective-action',
    'completion',
    'Complete corrective action',
    'corrective-action-plans/[id]/complete',
    [id()],
  ),
  action(
    'verify-corrective-action',
    'completion',
    'Verify corrective action',
    'corrective-action-plans/[id]/verify',
    [id()],
  ),
  action(
    'assess-payment',
    'settlement',
    'Assess payment eligibility',
    'payment-eligibilities',
    [
      milestone(),
      t('completionCertificateId', 'Completion certificate reference'),
      t('paymentTriggerRuleId', 'Payment trigger reference'),
    ],
  ),
  action(
    'entitlement',
    'settlement',
    'Calculate entitlement',
    'financial-entitlements',
    [
      milestone(),
      t('paymentEligibilityId', 'Eligibility reference'),
      currency(),
      n('grossEarnedAmountMinor', 'Gross earned in kobo'),
      n('variationsAmountMinor', 'Variations in kobo', 0),
      n('retentionAmountMinor', 'Retention in kobo', 0),
      n('taxAmountMinor', 'Tax in kobo', 0),
      n('penaltyAmountMinor', 'Penalties in kobo', 0),
    ],
  ),
  action(
    'confirm-entitlement',
    'settlement',
    'Confirm entitlement',
    'financial-entitlements/[id]/confirm',
    [id()],
  ),
  action('invoice', 'settlement', 'Submit an invoice', 'invoices', [
    milestone(),
    t('financialEntitlementId', 'Entitlement reference'),
    t('invoiceNumber', 'Invoice number'),
    n('amountMinor', 'Invoice amount in kobo'),
    currency(),
  ]),
  action(
    'approve-invoice',
    'settlement',
    'Approve an invoice',
    'invoices/[id]/approve',
    [id()],
  ),
  action(
    'funding',
    'settlement',
    'Record external institutional funding',
    'funding-commitments',
    [
      milestone(),
      t('providerKey', 'Institutional provider'),
      t('externalCustodyReference', 'External custody reference'),
      n('committedAmountMinor', 'Committed amount in kobo'),
      currency(),
    ],
  ),
  action(
    'confirm-funding',
    'settlement',
    'Verify funding with the institution',
    'funding-commitments/[id]/confirm',
    [id()],
  ),
  action(
    'reserve-funds',
    'settlement',
    'Reserve confirmed funding',
    'fund-reservations',
    [
      t('fundingCommitmentId', 'Confirmed funding reference'),
      t('invoiceId', 'Invoice reference'),
      n('reservedAmountMinor', 'Reservation in kobo'),
    ],
  ),
  action(
    'release',
    'finance',
    'Prepare a conditional release',
    'release-requests',
    [
      milestone(),
      t('financialEntitlementId', 'Entitlement reference'),
      t('invoiceId', 'Invoice reference'),
      t('fundReservationId', 'Reservation reference'),
      s('releaseType', 'Release type', ['FULL', 'PARTIAL', 'STAGED']),
      n('requestedAmountMinor', 'Requested amount in kobo'),
    ],
  ),
  action(
    'evaluate-release',
    'finance',
    'Evaluate release conditions',
    'release-requests/[id]/evaluate',
    [id()],
  ),
  action(
    'approval-threshold',
    'finance',
    'Set a financial approval threshold',
    'approval-thresholds',
    [
      currency(),
      n('minAmountMinor', 'Minimum in kobo'),
      n('maxAmountMinor', 'Maximum in kobo'),
      n('requiredApprovals', 'Required independent approvals'),
    ],
  ),
  action(
    'request-authorization',
    'finance',
    'Request financial authorization',
    'authorization-decisions',
    [
      t('releaseRequestId', 'Conditional release reference'),
      n('amountMinor', 'Amount in kobo'),
      currency(),
    ],
  ),
  action(
    'authorize',
    'finance',
    'Record an independent financial approval',
    'authorization-decisions/[id]/approve',
    [id(), t('rationale', 'Approval rationale')],
  ),
  action(
    'instruction',
    'finance',
    'Prepare a payment instruction',
    'payment-instructions',
    [
      t('releaseRequestId', 'Release reference'),
      { ...t('providerKey', 'Provider'), initial: 'paystack' },
      t('idempotencyKey', 'Unique payment reference'),
      t('beneficiaryReference', 'Verified provider recipient reference'),
      n('amountMinor', 'Amount in kobo'),
      currency(),
    ],
  ),
  action(
    'submit-payment',
    'finance',
    'Submit a governed sandbox payment',
    'payment-instructions/[id]/submit',
    [id()],
    true,
  ),
  action(
    'verify-payment',
    'finance',
    'Verify payment status',
    'payment-instructions/[id]/refresh-status',
    [id()],
  ),
  action(
    'reconcile',
    'finance',
    'Reconcile a payment',
    'reconciliation-records',
    [
      t('paymentInstructionId', 'Payment instruction reference'),
      t('providerStatementReference', 'Provider statement reference'),
      n('providerReportedAmountMinor', 'Provider-reported amount in kobo'),
      n('recordedAmountMinor', 'Recorded amount in kobo'),
    ],
  ),
  action(
    'post-ledger',
    'finance',
    'Post a balanced settlement journal',
    'ledger-entries',
    [
      t('paymentInstructionId', 'Payment instruction reference'),
      n('amountMinor', 'Amount in kobo'),
      currency(),
      t('debitDescription', 'Debit description'),
      t('creditDescription', 'Credit description'),
    ],
  ),
  action(
    'settlement-account',
    'finance',
    'Prepare final settlement',
    'final-settlement-accounts',
    [milestone(), currency()],
  ),
  action(
    'close-settlement',
    'finance',
    'Close a reconciled settlement',
    'final-settlement-accounts/[id]/close',
    [id()],
  ),
  action(
    'closure-certificate',
    'finance',
    'Issue a financial closure certificate',
    'financial-closure-certificates',
    [t('finalSettlementAccountId', 'Closed settlement account reference')],
  ),
  action(
    'refund-request',
    'providers',
    'Request a collection-bound refund',
    'refund-requests',
    [
      t('collectionReference', 'Paid collection reference'),
      n('amountMinor', 'Refund in kobo'),
      currency(),
      t('reason', 'Reason for refund'),
    ],
    true,
  ),
  action(
    'refund-approve',
    'providers',
    'Independently approve a refund',
    'refund-requests/[id]/approve',
    [id()],
    true,
  ),
  action(
    'refund-submit',
    'providers',
    'Submit an approved refund',
    'providers/paystack/refunds',
    [t('refundRequestId', 'Approved refund reference')],
    true,
  ),
  action(
    'collection',
    'providers',
    'Create a sandbox collection',
    'providers/paystack/collections',
    [t('email', 'Payer email'), n('amountMinor', 'Amount in kobo'), currency()],
    true,
  ),
  action(
    'verify-collection',
    'providers',
    'Verify a collection',
    'providers/paystack/verify-collection',
    [
      t('reference', 'Paystack transaction reference'),
      n('amountMinor', 'Expected amount in kobo'),
      currency(),
    ],
  ),
  action(
    'recipient',
    'providers',
    'Register a sandbox transfer recipient',
    'providers/paystack/recipients',
    [
      t('name', 'Account name'),
      t('accountNumber', 'Account number'),
      t('bankCode', 'Bank code'),
      currency(),
    ],
    true,
  ),
];

export function prepareLifecycleRequest(
  action: LifecycleAction,
  values: Record<string, unknown>,
): { path: string; body: Record<string, unknown> } {
  const body = { ...values };
  let path = action.path;
  if (path.includes('[id]')) {
    if (typeof values.id !== 'string' || !values.id.trim())
      throw new Error('RECORD_REFERENCE_REQUIRED');
    path = path.replace('[id]', encodeURIComponent(values.id));
    delete body.id;
  }
  return { path, body };
}
