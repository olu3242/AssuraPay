import type { IconName } from '../app/components/business-icon';
import type { PersonaWorkspaceId } from './persona-workspaces';

export const PERSONA_ICONS = {
  buyer: 'buyer',
  seller: 'seller',
  enterprise: 'enterprise',
  finance: 'finance',
  verifier: 'inspection',
  disputes: 'dispute',
  compliance: 'compliance',
  admin: 'configuration',
} as const satisfies Record<PersonaWorkspaceId, IconName>;
export const PILLAR_ICONS = {
  trust: 'compliance',
  agreements: 'agreement',
  execution: 'delivery',
  financial: 'finance',
  governance: 'dispute',
  intelligence: 'assistance',
} as const satisfies Record<string, IconName>;
export const RECORD_TAB_ICONS = {
  details: 'document',
  related: 'relationships',
  documents: 'evidence',
  activity: 'activity',
  history: 'audit',
} as const satisfies Record<string, IconName>;
export const CONFIGURATION_ICONS = {
  organization: 'enterprise',
  brand: 'branding',
  layout: 'objects',
  agreement: 'agreement',
  performance: 'blueprint',
  workflow: 'workflow',
  finance: 'finance',
  agent: 'agent',
  integration: 'integration',
} as const satisfies Record<string, IconName>;
export const AGENT_ICONS = {
  atlas: 'analysis',
  blueprint: 'blueprint',
  dod: 'criteria',
  evidence: 'evidence',
  validation: 'validation',
  risk: 'risk',
  settlement: 'finance',
  analytics: 'allocation',
  advisor: 'advice',
  coordinator: 'workflow',
} as const satisfies Record<string, IconName>;
export const RECORD_ICONS = {
  contracts: 'agreement',
  'performance-blueprints': 'blueprint',
  milestones: 'milestone',
  'definition-of-done-packages': 'criteria',
  'execution-workspaces': 'delivery',
  'completion-certificates': 'verified',
  'payment-eligibility': 'validation',
  'financial-entitlements': 'finance',
  invoices: 'invoice',
  'funding-commitments': 'funding',
  'fund-reservations': 'reservation',
  'release-requests': 'approval',
  'payment-instructions': 'deposit',
  'reconciliation-records': 'reconciliation',
  'ledger-entries': 'ledger',
  'final-settlement-accounts': 'settlement',
  disputes: 'dispute',
} as const satisfies Record<string, IconName>;
export const FEATURE_ICONS = {
  overview: 'home',
  agreements: 'agreement',
  counterparties: 'counterparty',
  programmes: 'programme',
  documents: 'document',
  milestones: 'milestone',
  deliverables: 'delivery',
  evidence: 'evidence',
  inspection: 'inspection',
  certification: 'verified',
  funding: 'funding',
  deposits: 'deposit',
  allocations: 'allocation',
  reservations: 'reservation',
  invoices: 'invoice',
  releases: 'approval',
  settlements: 'settlement',
  refunds: 'refund',
  ledger: 'ledger',
  reconciliation: 'reconciliation',
  approvals: 'approval',
  disputes: 'dispute',
  risk: 'risk',
  compliance: 'compliance',
  audit: 'audit',
  assistant: 'assistance',
  agents: 'agent',
  workflows: 'workflow',
  objects: 'objects',
  integrations: 'integration',
  configuration: 'configuration',
  notifications: 'notification',
  search: 'search',
} as const satisfies Record<string, IconName>;
export const STATUS_ICONS = {
  draft: 'draft',
  pending: 'pending',
  processing: 'processing',
  verified: 'verified',
  approved: 'approval',
  settled: 'settlement',
  restricted: 'restricted',
  exception: 'exception',
  blocked: 'blocked',
  rejected: 'rejected',
} as const satisfies Record<string, IconName>;
export type StatusKind = keyof typeof STATUS_ICONS;
const statusKinds: Record<string, StatusKind> = {
  DRAFT: 'draft',
  PENDING: 'pending',
  REQUESTED: 'pending',
  SUBMITTED: 'pending',
  REVIEW: 'pending',
  PENDING_REVIEW: 'pending',
  WAITING_HUMAN: 'pending',
  WAITING_EVENT: 'pending',
  QUEUED: 'pending',
  PROCESSING: 'processing',
  SUBMITTING: 'processing',
  RUNNING: 'processing',
  LOADING: 'processing',
  VERIFIED: 'verified',
  VALIDATED: 'verified',
  CERTIFIED: 'verified',
  APPROVED: 'approved',
  AUTHORIZED: 'approved',
  SETTLED: 'settled',
  RECONCILED: 'verified',
  RESTRICTED: 'restricted',
  SUSPENDED: 'restricted',
  ON_HOLD: 'restricted',
  EXCEPTION: 'exception',
  FAILED: 'exception',
  REVERSED: 'exception',
  BLOCKED: 'blocked',
  DENIED: 'blocked',
  REJECTED: 'rejected',
};
export function statusPresentation(status: string) {
  const normalized = status.trim().replaceAll(/[- ]/g, '_').toUpperCase();
  const kind = statusKinds[normalized];
  return {
    kind: kind ?? 'neutral',
    icon: kind ? STATUS_ICONS[kind] : ('info' as IconName),
    label:
      normalized === 'SETTLED'
        ? 'Settlement confirmed'
        : status
            .toLowerCase()
            .replaceAll('_', ' ')
            .replace(/^./, (letter) => letter.toUpperCase()),
  };
}
export function recordIcon(type: string): IconName {
  return RECORD_ICONS[type as keyof typeof RECORD_ICONS] ?? 'document';
}
export function routeIcon(route: string): IconName {
  const path = route.replace(/^\/api\/v1\//, '/').toLowerCase();
  const exact: Record<string, IconName> = {
    '/': 'home',
    '/configuration': 'configuration',
    '/setup': 'configuration',
    '/intelligence': 'assistance',
    '/enterprise-intelligence': 'advice',
    '/enterprise-analytics': 'allocation',
    '/workflow-intelligence': 'workflow',
    '/parties': 'counterparty',
    '/legal': 'compliance',
    '/organization': 'enterprise',
    '/settings': 'configuration',
    '/providers': 'integration',
    '/scenarios': 'demo',
    '/conversions': 'allocation',
    '/start': 'register',
    '/invitations': 'counterparty',
    '/signature-packages': 'agreement',
    '/clauses': 'document',
  };
  const match = Object.keys(exact)
    .filter(
      (key) => key !== '/' && (path === key || path.startsWith(key + '/')),
    )
    .sort((a, b) => b.length - a.length)[0];
  if (match) return exact[match];
  const rules: [RegExp, IconName][] = [
    [/refund/, 'refund'],
    [/reconcil/, 'reconciliation'],
    [/ledger/, 'ledger'],
    [/invoice/, 'invoice'],
    [/reserv/, 'reservation'],
    [/fund|escrow/, 'funding'],
    [/release|approv|authoriz/, 'approval'],
    [/settlement/, 'finance'],
    [/payment/, 'deposit'],
    [/evidence/, 'evidence'],
    [/inspection/, 'inspection'],
    [/complet|certificat/, 'verified'],
    [/readiness|validation/, 'validation'],
    [/blueprint/, 'blueprint'],
    [/milestone/, 'milestone'],
    [/deliver|execution/, 'delivery'],
    [/risk/, 'risk'],
    [/dispute/, 'dispute'],
    [/contract|agreement/, 'agreement'],
    [/notification/, 'notification'],
    [/search/, 'search'],
    [/audit/, 'audit'],
  ];
  return rules.find(([pattern]) => pattern.test(path))?.[1] ?? 'document';
}
export function actionIcon(id: string, financial = false): IconName {
  const action = id.toLowerCase();
  if (/refund/.test(action)) return 'refund';
  if (/approv|authoriz|decide|release/.test(action)) return 'approval';
  if (/upload|evidence/.test(action)) return 'upload';
  if (/export|download/.test(action)) return 'export';
  if (/edit|amend|revise/.test(action)) return 'edit';
  if (/submit|publish/.test(action)) return financial ? 'approval' : 'verified';
  if (/create|define|schedule|template/.test(action)) return 'create';
  return routeIcon('/' + action);
}
