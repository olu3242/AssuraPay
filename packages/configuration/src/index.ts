import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  canonicalJson,
  requireActiveWorkspace,
  type RequestContext,
  type TrustPersistence,
} from '@assurapay/shared';
import {
  COMMERCIAL_COMMITMENT_FLOW_V1,
  type FlowDefinition,
} from '@assurapay/flow-orchestration';
export const CONFIGURATION_AGENT_IDS = [
  'atlas',
  'blueprint',
  'dod',
  'evidence',
  'validation',
  'risk',
  'settlement',
  'analytics',
  'advisor',
  'coordinator',
] as const;
export type ConfigurationAgentId = (typeof CONFIGURATION_AGENT_IDS)[number];

const text = z.string().trim().min(1).max(200);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const shapes = {
  organization: z
    .object({
      businessName: text,
      industry: z.enum(['equipment', 'construction', 'power', 'trade']),
      departments: z.array(text).max(100),
      defaultCurrency: z.literal('NGN'),
      legalName: text.optional(),
      registrationNumber: z.string().trim().min(1).max(100).optional(),
      email: z.string().trim().email().max(254).optional(),
      phone: z.string().trim().regex(/^\+?[0-9][0-9 ().-]{6,31}$/).refine(value => { const digits = value.replace(/\D/g, '').length; return digits >= 7 && digits <= 15; }).optional(),
      website: z.string().trim().url().max(2048).refine(value => { try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !value.includes('?') && !value.includes('#'); } catch { return false; } }).optional(),
      address: z.object({ line1: z.string().trim().min(1).max(300), line2: z.string().trim().min(1).max(300).optional(), city: text.optional(), state: text.optional(), postalCode: z.string().trim().min(1).max(30).optional() }).strict().optional(),
      country: z.string().regex(/^[A-Z]{2}$/).optional(),
      timeZone: z.string().trim().min(1).max(100).refine(value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; } }).optional(),
      locale: z.string().trim().min(2).max(50).refine(value => { try { return Intl.DateTimeFormat.supportedLocalesOf([value]).length === 1; } catch { return false; } }).optional(),
      fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
    })
    .strict(),
  brand: z
    .object({
      persona: z.enum([
        'buyer',
        'seller',
        'enterprise',
        'finance',
        'verifier',
        'disputes',
        'compliance',
        'admin',
      ]),
      primary: color,
      hover: color,
      soft: color,
    })
    .strict()
    .refine(
      (value) =>
        [value.primary, value.hover].every(
          (color) => contrastOnWhite(color) >= 4.5,
        ),
      'Brand action colors must meet text contrast requirements',
    ),
  layout: z
    .object({
      objectType: text,
      fields: z
        .array(
          text.refine(
            (value) =>
              !/password|secret|token|authorization|accountNumber/i.test(value),
          ),
        )
        .min(1)
        .max(40),
      relatedLists: z.array(text).max(20),
      tabs: z
        .array(z.enum(['Details', 'Related', 'Documents', 'Activity', 'Audit']))
        .min(1)
        .refine((tabs) => tabs.includes('Details') && tabs.includes('Audit')),
    })
    .strict(),
  agreement: z
    .object({
      templateKey: text,
      content: z.string().min(1).max(50000),
      requiredVariables: z.array(text).max(50),
    })
    .strict(),
  performance: z
    .object({
      industry: z.enum(['equipment', 'construction', 'power']),
      milestones: z
        .array(
          z
            .object({
              title: text,
              evidence: z.array(text).min(1),
              acceptanceCriteria: z.array(text).min(1),
            })
            .strict(),
        )
        .min(1)
        .max(100),
    })
    .strict(),
  workflow: z
    .object({
      name: text,
      stepTitles: z
        .record(z.string(), text)
        .default({})
        .refine(
          (titles) =>
            Object.keys(titles).every((key) =>
              COMMERCIAL_COMMITMENT_FLOW_V1.steps.some(
                (step) => step.id === key,
              ),
            ),
          'Unknown canonical workflow step',
        ),
      deadlineHours: z.number().int().min(1).max(8760),
      escalationRole: z.enum([
        'RELEASE_APPROVER',
        'WORKSPACE_ADMIN',
        'REVIEWER',
      ]),
    })
    .strict(),
  finance: z
    .object({
      currency: z.literal('NGN'),
      retentionPercent: z.number().min(0).max(100),
      requiredApprovals: z.number().int().min(1).max(10),
      minAmountMinor: z.number().int().nonnegative().safe(),
      maxAmountMinor: z.number().int().positive().safe(),
      refundIndependentApproval: z.literal(true),
    })
    .strict()
    .refine(
      (value) => value.maxAmountMinor > value.minAmountMinor,
      'Invalid threshold range',
    ),
  agent: z
    .object({
      agentId: z.enum(CONFIGURATION_AGENT_IDS),
      enabled: z.boolean(),
      autonomy: z.literal('PROPOSE_ONLY'),
      maxCostMinor: z.number().int().nonnegative().safe(),
      maxRequestsPerMinute: z.number().int().min(1).max(60),
      knowledgeReferences: z.array(text).max(40),
    })
    .strict(),
  integration: z
    .object({
      provider: z.enum(['supabase', 'paystack', 'resend', 'institutional']),
      credentialReference: z.enum([
        'SUPABASE_PUBLISHABLE_KEY',
        'PAYSTACK_SECRET_KEY',
        'RESEND_API_KEY',
        'INSTITUTIONAL_CREDENTIAL_REFERENCE',
      ]),
      mode: z.literal('sandbox'),
      livePaymentsEnabled: z.literal(false),
    })
    .strict()
    .refine(
      (value) =>
        ({
          supabase: 'SUPABASE_PUBLISHABLE_KEY',
          paystack: 'PAYSTACK_SECRET_KEY',
          resend: 'RESEND_API_KEY',
          institutional: 'INSTITUTIONAL_CREDENTIAL_REFERENCE',
        })[value.provider] === value.credentialReference,
    ),
} as const;
export type ConfigurationKind = keyof typeof shapes;
export const CONFIGURATION_KINDS = Object.keys(shapes) as ConfigurationKind[];
export type ConfigurationState =
  | 'DRAFT'
  | 'VALIDATED'
  | 'SIMULATED'
  | 'REVIEW'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'MONITORED'
  | 'SUPERSEDED';
export type ConfigurationVersion = {
  id: string;
  tenantId: string;
  workspaceId: string;
  kind: ConfigurationKind;
  name: string;
  payload: Record<string, unknown>;
  contentHash: string;
  createdBy: string;
  createdAt: string;
  effectiveFrom: string;
  effectiveTo?: string;
  baseVersionId?: string;
};
type Transition = {
  id: string;
  tenantId: string;
  workspaceId: string;
  versionId: string;
  from: ConfigurationState;
  to: ConfigurationState;
  actorId: string;
  createdAt: string;
  sequence: number;
};
const steps: ConfigurationState[] = [
  'DRAFT',
  'VALIDATED',
  'SIMULATED',
  'REVIEW',
  'APPROVED',
  'PUBLISHED',
  'MONITORED',
  'SUPERSEDED',
];
function contrastOnWhite(value: string) {
  const rgb = [1, 3, 5]
    .map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  return 1.05 / (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 + 0.05);
}
export const configurationId = (value: string) => {
  const hex = createHash('sha256').update(value).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

/** Versioned application configuration; protected domain state remains owned by its canonical services. */
export class ConfigurationService {
  constructor(
    private readonly store: TrustPersistence,
    private readonly apply?: (
      context: RequestContext,
      version: ConfigurationVersion,
      store: TrustPersistence,
    ) => Promise<void>,
  ) {}
  async list(context: RequestContext) {
    requireActiveWorkspace(context);
    const versions = (
      await this.store.list<ConfigurationVersion>('configurationVersions')
    ).filter((row) => row.workspaceId === context.activeWorkspaceId);
    const transitions = (
      await this.store.list<Transition>('configurationTransitions')
    ).filter((row) => row.workspaceId === context.activeWorkspaceId);
    return versions.map((version) => ({
      ...version,
      state:
        transitions
          .filter((row) => row.versionId === version.id)
          .sort((a, b) => b.sequence - a.sequence)[0]?.to ??
        ('DRAFT' as ConfigurationState),
    }));
  }
  async create(
    context: RequestContext,
    input: {
      kind: ConfigurationKind;
      name: string;
      payload: Record<string, unknown>;
      baseVersionId?: string;
      effectiveFrom?: string;
      effectiveTo?: string;
    },
  ) {
    requireActiveWorkspace(context);
    if (!CONFIGURATION_KINDS.includes(input.kind))
      throw new Error('CONFIGURATION_KIND_INVALID');
    let payload = input.payload;
    if (input.baseVersionId) {
      const base = (await this.list(context)).find(
        (row) =>
          row.id === input.baseVersionId &&
          row.kind === input.kind &&
          ['PUBLISHED', 'MONITORED', 'SUPERSEDED'].includes(row.state),
      );
      if (!base) throw new Error('CONFIGURATION_BASE_NOT_FOUND');
      payload = { ...base.payload, ...payload };
    }
    const effectiveFrom = input.effectiveFrom ?? new Date().toISOString();
    if (
      !Number.isFinite(Date.parse(effectiveFrom)) ||
      (input.effectiveTo &&
        (!Number.isFinite(Date.parse(input.effectiveTo)) ||
          Date.parse(input.effectiveTo) <= Date.parse(effectiveFrom)))
    )
      throw new Error('CONFIGURATION_EFFECTIVE_DATE_INVALID');
    const validated = shapes[input.kind].parse(payload) as Record<
      string,
      unknown
    >;
    const version: ConfigurationVersion = {
      id: randomUUID(),
      tenantId: context.tenantId,
      workspaceId: context.activeWorkspaceId,
      kind: input.kind,
      name: text.parse(input.name),
      payload: validated,
      contentHash: createHash('sha256')
        .update(canonicalJson(validated))
        .digest('hex'),
      createdBy: context.actorUserId,
      createdAt: new Date().toISOString(),
      effectiveFrom,
      ...(input.effectiveTo ? { effectiveTo: input.effectiveTo } : {}),
      ...(input.baseVersionId ? { baseVersionId: input.baseVersionId } : {}),
    };
    await this.store.transaction(async (tx) => {
      await tx.append('configurationVersions', version);
      await tx.audit({
        actorId: context.actorUserId,
        tenantId: context.tenantId,
        workspaceId: context.activeWorkspaceId,
        aggregateType: 'ConfigurationVersion',
        aggregateId: version.id,
        eventType: 'ConfigurationDrafted',
        correlationId: context.correlationId,
        metadata: { kind: version.kind, contentHash: version.contentHash },
      });
    });
    return version;
  }
  async transition(
    context: RequestContext,
    id: string,
    to: ConfigurationState,
  ) {
    const version = (await this.list(context)).find((row) => row.id === id);
    if (!version) throw new Error('CONFIGURATION_NOT_FOUND');
    const expected = steps[steps.indexOf(version.state) + 1];
    if (to !== expected) throw new Error('CONFIGURATION_TRANSITION_INVALID');
    if (to === 'APPROVED' && version.createdBy === context.actorUserId)
      throw new Error('CONFIGURATION_SELF_APPROVAL_DENIED');
    shapes[version.kind].parse(version.payload);
    if (to === 'SIMULATED') this.simulate(version);
    const transition: Transition = {
      id: configurationId(`${id}:${version.state}`),
      tenantId: context.tenantId!,
      workspaceId: version.workspaceId,
      versionId: id,
      from: version.state,
      to,
      actorId: context.actorUserId,
      createdAt: new Date().toISOString(),
      sequence: steps.indexOf(to),
    };
    await this.store.transaction(async (tx) => {
      await tx.append('configurationTransitions', transition);
      if (
        to === 'PUBLISHED' &&
        Date.parse(version.effectiveFrom) <= Date.now() &&
        (!version.effectiveTo || Date.parse(version.effectiveTo) > Date.now())
      )
        await this.activate(context, version, tx);
      await tx.audit({
        actorId: context.actorUserId,
        tenantId: context.tenantId,
        workspaceId: version.workspaceId,
        aggregateType: 'ConfigurationVersion',
        aggregateId: id,
        eventType: `Configuration${to}`,
        correlationId: context.correlationId,
        metadata: { contentHash: version.contentHash, kind: version.kind },
      });
      await tx.emit({
        tenantId: context.tenantId,
        workspaceId: version.workspaceId,
        eventType: 'ProductConfigurationChanged',
        aggregateType: 'ConfigurationVersion',
        aggregateId: id,
        eventVersion: 1,
        correlationId: context.correlationId,
        payload: { versionId: id, state: to },
      });
    });
    return { ...version, state: to };
  }
  private async activate(
    context: RequestContext,
    version: ConfigurationVersion,
    store: TrustPersistence,
  ) {
    if (!this.apply || version.kind !== 'agreement') return;
    if (
      (await store.list<{ id: string }>('configurationApplications')).some(
        (row) => row.id === version.id,
      )
    )
      return;
    await store.append('configurationApplications', {
      id: version.id,
      tenantId: context.tenantId,
      workspaceId: version.workspaceId,
      versionId: version.id,
      appliedAt: new Date().toISOString(),
    });
    await this.apply(context, version, store);
  }
  async applyEffective(context: RequestContext) {
    const effective = await this.effective(context, 'agreement');
    const seen = new Set<string>();
    for (const version of effective) {
      const key = String(version.payload.templateKey);
      if (seen.has(key)) continue;
      seen.add(key);
      await this.store.transaction((tx) => this.activate(context, version, tx));
    }
    return (await this.list(context))
      .filter(
        (version) =>
          ['PUBLISHED', 'MONITORED'].includes(version.state) &&
          Date.parse(version.effectiveFrom) > Date.now(),
      )
      .map((version) => version.effectiveFrom)
      .sort()[0];
  }
  simulate(version: ConfigurationVersion) {
    shapes[version.kind].parse(version.payload);
    return {
      synthetic: true,
      applicableIndustry: version.payload.industry ?? 'workspace',
      mandatorySafeguards: [
        'entitlement',
        'certification',
        'independent authorization',
        'funding confirmation',
        'holds',
        'reconciliation',
      ],
      affectedArea: version.kind,
      impact:
        version.kind === 'workflow'
          ? configuredFlow(version).steps.map((step) => step.title)
          : Object.keys(version.payload),
    };
  }
  async effective(
    context: RequestContext,
    kind: ConfigurationKind,
    at = new Date(),
  ) {
    return (await this.list(context))
      .filter(
        (row) =>
          row.kind === kind &&
          ['PUBLISHED', 'MONITORED'].includes(row.state) &&
          Date.parse(row.effectiveFrom) <= at.getTime() &&
          (!row.effectiveTo || Date.parse(row.effectiveTo) > at.getTime()),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
export function configuredFlow(version: ConfigurationVersion): FlowDefinition {
  const payload = shapes.workflow.parse(version.payload);
  return {
    ...COMMERCIAL_COMMITMENT_FLOW_V1,
    id: `CONFIGURED_${version.workspaceId}_${version.id}`,
    version: 1,
    name: payload.name,
    steps: COMMERCIAL_COMMITMENT_FLOW_V1.steps.map((step) => ({
      ...step,
      title: payload.stepTitles[step.id] ?? step.title,
    })),
  };
}
