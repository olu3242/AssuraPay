export const PRODUCT_PILLARS = [
  {
    id: 'trust',
    title: 'Trust & Identity',
    href: '/parties',
    description: 'Know your counterparties and control access.',
  },
  {
    id: 'agreements',
    title: 'Intelligent Agreements',
    href: '/contracts',
    description: 'Turn commitments into clear, reviewable agreements.',
  },
  {
    id: 'execution',
    title: 'Execution & Performance',
    href: '/performance-blueprint',
    description: 'Plan delivery and verify the agreed outcomes.',
  },
  {
    id: 'financial',
    title: 'Financial Assurance',
    href: '/settlement-assurance',
    description: 'Connect legitimate obligations to authorized settlement.',
  },
  {
    id: 'governance',
    title: 'Governance & Accountability',
    href: '/approvals',
    description: 'Keep decisions, evidence and responsibility visible.',
  },
  {
    id: 'intelligence',
    title: 'Agentic Intelligence',
    href: '/intelligence',
    description: 'Review contextual recommendations with human authority.',
  },
] as const;
export const PERSONA_THEMES = {
  buyer: { primary: '#1D4ED8', hover: '#1E40AF', soft: '#DBEAFE' },
  seller: { primary: '#047857', hover: '#065F46', soft: '#D1FAE5' },
  enterprise: { primary: '#4338CA', hover: '#3730A3', soft: '#E0E7FF' },
  finance: { primary: '#0E7490', hover: '#155E75', soft: '#CFFAFE' },
  verifier: { primary: '#B45309', hover: '#92400E', soft: '#FEF3C7' },
  disputes: { primary: '#7E22CE', hover: '#6B21A8', soft: '#F3E8FF' },
  compliance: { primary: '#475569', hover: '#334155', soft: '#F1F5F9' },
  admin: { primary: '#0F172A', hover: '#020617', soft: '#E2E8F0' },
} as const;
/** A known explicit route selects its display palette only; engine authority
 * continues to come from the independently resolved permissions. */
export function personaPresentation(path: string, allowed: readonly string[]) {
  const candidate = path.startsWith('/workspace/') ? path.split('/')[2] : undefined;
  const known = (value?: string): value is keyof typeof PERSONA_THEMES =>
    !!value && Object.prototype.hasOwnProperty.call(PERSONA_THEMES, value);
  return known(candidate) ? candidate : allowed.find(known);
}
export const CONTEXTUAL_AGENTS = [
  {
    id: 'atlas',
    title: 'Atlas',
    purpose: 'Review agreement intake and governed proposals.',
    href: '/agreement-intelligence',
  },
  {
    id: 'blueprint',
    title: 'Blueprint',
    purpose: 'Structure obligations and delivery plans.',
    href: '/performance-blueprint',
  },
  {
    id: 'dod',
    title: 'DoD',
    purpose: 'Clarify acceptance and completion requirements.',
    href: '/performance-blueprint',
  },
  {
    id: 'evidence',
    title: 'Evidence',
    purpose: 'Identify missing delivery evidence.',
    href: '/execution-orchestration',
  },
  {
    id: 'validation',
    title: 'Validation',
    purpose: 'Review validation and acceptance exceptions.',
    href: '/completion-assurance',
  },
  {
    id: 'risk',
    title: 'Risk',
    purpose: 'Review counterparty assurance and risk findings.',
    href: '/parties',
  },
  {
    id: 'settlement',
    title: 'Settlement',
    purpose: 'Explain funding and settlement readiness.',
    href: '/settlement-assurance',
  },
  {
    id: 'analytics',
    title: 'Analytics',
    purpose: 'Read governed portfolio and payment reporting.',
    href: '/enterprise-analytics',
  },
  {
    id: 'advisor',
    title: 'Advisor',
    purpose: 'Prepare recommendations for authorized review.',
    href: '/enterprise-intelligence',
  },
  {
    id: 'coordinator',
    title: 'Coordinator',
    purpose: 'Monitor durable journeys and outstanding tasks.',
    href: '/workflow-intelligence',
  },
] as const;
export const INDUSTRY_TEMPLATES = [
  {
    id: 'equipment',
    name: 'Equipment procurement',
    agreement: 'Purchase agreement',
    milestones: [
      'Order confirmed',
      'Delivery inspected',
      'Acceptance recorded',
    ],
    evidence: ['Delivery note', 'Inspection record'],
    retentionPercent: 10,
  },
  {
    id: 'construction',
    name: 'Construction',
    agreement: 'Works agreement',
    milestones: [
      'Mobilization',
      'Engineering inspection',
      'Practical completion',
    ],
    evidence: ['Engineer certification', 'Site inspection'],
    retentionPercent: 5,
  },
  {
    id: 'power',
    name: 'Power programme',
    agreement: 'Programme agreement',
    milestones: [
      'Contractual liability verification',
      'Independent technical validation',
      'Authorized prospective expenditure',
    ],
    evidence: [
      'Contract entitlement',
      'Independent verification',
      'Institutional authorization',
    ],
    retentionPercent: 0,
  },
] as const;

export const PRODUCT_MODULES = {
  trust: [
    { label: 'Counterparties & verification', href: '/parties' },
    { label: 'Organizations & access', href: '/setup' },
    { label: 'Legal policies & holds', href: '/legal' },
  ],
  agreements: [
    { label: 'Authoring, negotiation & execution', href: '/contracts' },
    { label: 'Invitations & onboarding', href: '/invitations' },
    { label: 'Clause library', href: '/clauses' },
    { label: 'Agreement analysis', href: '/agreement-intelligence' },
    { label: 'Signature packages', href: '/signature-packages' },
  ],
  execution: [
    {
      label: 'Delivery plans & completion rules',
      href: '/performance-blueprint',
    },
    {
      label: 'Acceptance criteria & baselines',
      href: '/performance-readiness',
    },
    {
      label: 'Execution, evidence & testing',
      href: '/execution-orchestration',
    },
    { label: 'Inspection & certification', href: '/completion-assurance' },
  ],
  financial: [
    {
      label: 'Eligibility, entitlements & funding',
      href: '/settlement-assurance',
    },
    {
      label: 'Payments, reconciliation & refunds',
      href: '/settlement-execution',
    },
    { label: 'Provider sandbox', href: '/providers' },
    { label: 'Financial position', href: '/settlements' },
  ],
  governance: [
    { label: 'Approval decisions', href: '/approvals' },
    { label: 'Disputes', href: '/disputes' },
    { label: 'Workflow monitoring', href: '/workflow-intelligence' },
    { label: 'Configuration governance', href: '/configuration' },
  ],
  intelligence: [
    { label: 'Contextual assistance', href: '/intelligence' },
    { label: 'Enterprise indicators', href: '/enterprise-intelligence' },
    { label: 'Portfolio analytics', href: '/enterprise-analytics' },
    { label: 'Protected illustrations', href: '/scenarios' },
  ],
} as const;

export function productPillarForPath(path: string) {
  if (path.startsWith('/configuration') || path.startsWith('/setup'))
    return 'governance';
  if (path.startsWith('/records/')) {
    const type = path.split('/')[2];
    if (type === 'contracts') return 'agreements';
    if (
      [
        'performance-blueprints',
        'milestones',
        'definition-of-done-packages',
        'execution-workspaces',
        'completion-certificates',
      ].includes(type)
    )
      return 'execution';
    if (type === 'disputes') return 'governance';
    return 'financial';
  }
  return PRODUCT_PILLARS.find((pillar) =>
    [
      pillar.href,
      ...PRODUCT_MODULES[pillar.id].map((module) => module.href),
    ].some((href) => path === href || path.startsWith(href + '/')),
  )?.id;
}
