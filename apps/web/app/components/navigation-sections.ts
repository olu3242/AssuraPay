/** Presentation routing only. These section labels do not grant access to any route. */
export const SECTIONS = [
  {
    label: 'Account & workspace',
    href: '/start',
    roots: ['start', 'auth', 'onboarding', 'settings', 'workspace'],
  },
  {
    label: 'Trust & identity',
    href: '/parties',
    roots: ['parties', 'legal', 'organization'],
  },
  {
    label: 'Agreements',
    href: '/contracts',
    roots: [
      'contracts',
      'commercial-journey',
      'agreement-intelligence',
      'clauses',
      'signature-packages',
    ],
  },
  {
    label: 'Performance',
    href: '/performance-blueprint',
    roots: ['performance-blueprint', 'performance-readiness'],
  },
  {
    label: 'Execution',
    href: '/execution',
    roots: ['execution', 'execution-orchestration', 'completion-assurance'],
  },
  {
    label: 'Financial assurance',
    href: '/settlements',
    roots: [
      'settlements',
      'settlement-assurance',
      'settlement-execution',
      'disputes',
    ],
  },
  { label: 'Approvals', href: '/approvals', roots: ['approvals'] },
  {
    label: 'Intelligence',
    href: '/workflow-intelligence',
    roots: [
      'workflow-intelligence',
      'enterprise-intelligence',
      'enterprise-analytics',
    ],
  },
] as const;

const RECORD_SECTIONS: Readonly<Record<string, string>> = {
  contracts: '/contracts',
  'performance-blueprints': '/performance-blueprint',
  milestones: '/performance-blueprint',
  'definition-of-done-packages': '/performance-blueprint',
  'execution-workspaces': '/execution',
  'completion-certificates': '/execution',
  'payment-eligibility': '/settlements',
  'financial-entitlements': '/settlements',
  invoices: '/settlements',
  'funding-commitments': '/settlements',
  'fund-reservations': '/settlements',
  'release-requests': '/settlements',
  'payment-instructions': '/settlements',
  'reconciliation-records': '/settlements',
  'ledger-entries': '/settlements',
  'final-settlement-accounts': '/settlements',
  disputes: '/settlements',
};

export function activeSection(pathname: string): string | undefined {
  const [, root, recordType] = pathname.split('/');
  if (root === 'records') {
    return Object.prototype.hasOwnProperty.call(RECORD_SECTIONS, recordType)
      ? RECORD_SECTIONS[recordType]
      : undefined;
  }
  return SECTIONS.find((section) =>
    section.roots.some((segment) => segment === root),
  )?.href;
}
