import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { RequestContext } from '@assurapay/shared';
import { ConfigurationService, configuredFlow } from './index';
import {
  COMMERCIAL_COMMITMENT_FLOW_V1,
  FlowRegistry,
  FlowOrchestrator,
} from '@assurapay/flow-orchestration';
const context: RequestContext = {
  actorUserId: 'author',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'config',
};
describe('governed configuration versions', () => {
  it('preserves existing organization payloads and versions a complete optional company profile', async () => {
    const service = new ConfigurationService(new InMemoryTrustStore());
    const existing = { businessName: 'AssuraPay Customer', industry: 'equipment', departments: ['Operations'], defaultCurrency: 'NGN' };
    expect((await service.create(context, { kind: 'organization', name: 'Existing', payload: existing })).payload).toEqual(existing);
    const profile = { ...existing, legalName: 'Customer Limited', registrationNumber: 'RC12345', email: 'operations@example.test', phone: '+234 803 123 4567', website: 'https://customer.example.test', address: { line1: '10 Example Street', city: 'Abuja', state: 'FCT', postalCode: '900001' }, country: 'NG', timeZone: 'Africa/Lagos', locale: 'en-NG', fiscalYearStartMonth: 1 };
    const version = await service.create(context, { kind: 'organization', name: 'Company profile', payload: profile });
    expect(version.payload).toEqual(profile);
    expect(await service.effective(context, 'organization')).toEqual([]);
    for (const state of ['VALIDATED', 'SIMULATED', 'REVIEW'] as const) await service.transition(context, version.id, state);
    await expect(service.transition(context, version.id, 'APPROVED')).rejects.toThrow('CONFIGURATION_SELF_APPROVAL_DENIED');
    await service.transition({ ...context, actorUserId: 'independent' }, version.id, 'APPROVED');
    await service.transition(context, version.id, 'PUBLISHED');
    expect((await service.effective(context, 'organization'))[0].payload).toEqual(profile);
  });
  it('refuses credential-like extras, unsafe company URLs and invalid localization without writing a version', async () => {
    const store = new InMemoryTrustStore(), service = new ConfigurationService(store);
    const base = { businessName: 'Customer', industry: 'equipment', departments: [], defaultCurrency: 'NGN' };
    for (const change of [{ website: 'https://owner:private@example.test' }, { website: 'javascript:alert(1)' }, { website: 'https://example.test?secret=value' }, { email: 'invalid' }, { phone: 'javascript:1234567' }, { timeZone: 'Invalid/Region' }, { locale: 'invalid_locale' }, { fiscalYearStartMonth: 13 }, { country: 'Nigeria' }, { address: { line1: 'Street', secret: 'never-store' } }, { platformAdministration: { role: 'PLATFORM_ADMIN' } }])
      await expect(service.create(context, { kind: 'organization', name: 'Invalid', payload: { ...base, ...change } })).rejects.toThrow();
    expect(await store.list('configurationVersions')).toEqual([]);
  });
  it('materializes scheduled agreement templates once after their effective date', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2029-01-01T00:00:00Z'));
      const store = new InMemoryTrustStore(),
        apply = vi.fn().mockResolvedValue(undefined),
        service = new ConfigurationService(store, apply);
      const version = await service.create(context, {
        kind: 'agreement',
        name: 'Scheduled template',
        effectiveFrom: '2030-01-01T00:00:00Z',
        payload: {
          templateKey: 'equipment',
          content: 'Reviewed delivery terms',
          requiredVariables: [],
        },
      });
      for (const state of [
        'VALIDATED',
        'SIMULATED',
        'REVIEW',
        'APPROVED',
        'PUBLISHED',
      ] as const)
        await service.transition(
          state === 'APPROVED'
            ? { ...context, actorUserId: 'independent' }
            : context,
          version.id,
          state,
        );
      expect(apply).not.toHaveBeenCalled();
      expect(await service.applyEffective(context)).toBe(
        '2030-01-01T00:00:00Z',
      );
      vi.setSystemTime(new Date('2030-02-01'));
      await service.applyEffective(context);
      await service.applyEffective(context);
      expect(apply).toHaveBeenCalledOnce();
      expect(await store.list('configurationApplications')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it.each(['equipment', 'construction', 'power'])(
    'runs %s configuration through the same protected orchestration',
    async (industry) => {
      const store = new InMemoryTrustStore(),
        service = new ConfigurationService(store);
      const version = await service.create(context, {
        kind: 'workflow',
        name: industry,
        payload: {
          name: industry,
          stepTitles: { evidence: `${industry} evidence` },
          deadlineHours: 24,
          escalationRole: 'REVIEWER',
        },
      });
      for (const state of [
        'VALIDATED',
        'SIMULATED',
        'REVIEW',
        'APPROVED',
        'PUBLISHED',
      ] as const)
        await service.transition(
          state === 'APPROVED'
            ? { ...context, actorUserId: 'independent' }
            : context,
          version.id,
          state,
        );
      const registry = new FlowRegistry();
      const definition = configuredFlow(version);
      registry.register(definition);
      const engine = new FlowOrchestrator(store, registry);
      const flow = await engine.start(context, {
        flowDefinitionId: definition.id,
        flowVersion: 1,
        organizationId: 'organization',
        transactionId: industry,
        idempotencyKey: industry,
      });
      await engine.dispatch(context, flow.id, 'agreement-executed');
      expect((await engine.get(context, flow.id)).state).toBe('WAITING_EVENT');
      expect(definition.steps).toEqual(
        COMMERCIAL_COMMITMENT_FLOW_V1.steps.map((step) => ({
          ...step,
          title: step.id === 'evidence' ? `${industry} evidence` : step.title,
        })),
      );
      expect(await store.list('paymentInstructions')).toEqual([]);
    },
  );
  it('honors effective dates and supersession without rewriting historical versions', async () => {
    const service = new ConfigurationService(new InMemoryTrustStore());
    const version = await service.create(context, {
      kind: 'finance',
      name: 'Scheduled policy',
      effectiveFrom: '2030-01-01T00:00:00Z',
      effectiveTo: '2031-01-01T00:00:00Z',
      payload: {
        currency: 'NGN',
        retentionPercent: 5,
        requiredApprovals: 2,
        minAmountMinor: 0,
        maxAmountMinor: 100000,
        refundIndependentApproval: true,
      },
    });
    for (const state of [
      'VALIDATED',
      'SIMULATED',
      'REVIEW',
      'APPROVED',
      'PUBLISHED',
    ] as const)
      await service.transition(
        state === 'APPROVED'
          ? { ...context, actorUserId: 'independent' }
          : context,
        version.id,
        state,
      );
    expect(
      await service.effective(context, 'finance', new Date('2029-01-01')),
    ).toEqual([]);
    expect(
      await service.effective(context, 'finance', new Date('2030-03-01')),
    ).toHaveLength(1);
    expect(
      await service.effective(context, 'finance', new Date('2031-03-01')),
    ).toEqual([]);
    await service.transition(context, version.id, 'MONITORED');
    await service.transition(context, version.id, 'SUPERSEDED');
    expect(
      await service.effective(context, 'finance', new Date('2030-03-01')),
    ).toEqual([]);
  });
  it('retains immutable versions and requires independent approval before publishing', async () => {
    const store = new InMemoryTrustStore(),
      service = new ConfigurationService(store);
    const version = await service.create(context, {
      kind: 'workflow',
      name: 'Equipment delivery',
      payload: {
        name: 'Equipment delivery',
        stepTitles: { evidence: 'Delivery evidence' },
        deadlineHours: 48,
        escalationRole: 'REVIEWER',
      },
    });
    await expect(
      service.transition(context, version.id, 'PUBLISHED'),
    ).rejects.toThrow('CONFIGURATION_TRANSITION_INVALID');
    for (const state of ['VALIDATED', 'SIMULATED', 'REVIEW'] as const)
      await service.transition(context, version.id, state);
    await expect(
      service.transition(context, version.id, 'APPROVED'),
    ).rejects.toThrow('CONFIGURATION_SELF_APPROVAL_DENIED');
    await service.transition(
      { ...context, actorUserId: 'independent' },
      version.id,
      'APPROVED',
    );
    await service.transition(context, version.id, 'PUBLISHED');
    expect(await service.effective(context, 'workflow')).toHaveLength(1);
    expect(
      await service.effective(
        { ...context, activeWorkspaceId: 'other', memberships: ['other'] },
        'workflow',
      ),
    ).toEqual([]);
    const flow = configuredFlow(version);
    expect(flow.steps.map((step) => step.waitForEvent)).toEqual(
      COMMERCIAL_COMMITMENT_FLOW_V1.steps.map((step) => step.waitForEvent),
    );
    expect(flow.steps.find((step) => step.id === 'evidence')?.title).toBe(
      'Delivery evidence',
    );
    expect((await store.list('configurationVersions'))[0]).not.toHaveProperty(
      'state',
    );
  });
  it('rejects unsafe financial, autonomy and integration configuration', async () => {
    const service = new ConfigurationService(new InMemoryTrustStore());
    await expect(
      service.create(context, {
        kind: 'finance',
        name: 'Unsafe',
        payload: { requiredApprovals: 0, refundIndependentApproval: false },
      }),
    ).rejects.toThrow();
    await expect(
      service.create(context, {
        kind: 'integration',
        name: 'Unsafe',
        payload: {
          provider: 'paystack',
          credentialReference: 'sk_live_secret',
          mode: 'live',
          livePaymentsEnabled: true,
        },
      }),
    ).rejects.toThrow();
    await expect(
      service.create(context, {
        kind: 'agent',
        name: 'Unsafe',
        payload: {
          agentId: 'atlas',
          enabled: true,
          autonomy: 'EXECUTE_PAYMENTS',
          maxCostMinor: 0,
          maxRequestsPerMinute: 1,
          knowledgeReferences: [],
        },
      }),
    ).rejects.toThrow();
  });
});
