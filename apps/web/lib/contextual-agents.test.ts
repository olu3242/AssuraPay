import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { RequestContext } from '@assurapay/shared';
const state = vi.hoisted(() => ({
  store: undefined as unknown as InMemoryTrustStore,
  disabled: '',
}));
vi.mock('./persistence', () => ({
  trustStore: { list: (name: string) => state.store.list(name) },
}));
vi.mock('./configuration-app', () => ({
  configurations: {
    effective: async () =>
      state.disabled
        ? [{ payload: { agentId: state.disabled, enabled: false } }]
        : [],
  },
}));
import { contextualAssistance } from './contextual-assistance';
import { CONTEXTUAL_AGENTS } from './product-model';
import { RECORD_TYPES } from './record-reads';
const context: RequestContext = {
  actorUserId: 'actor',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'contextual-agents',
};
describe('FE07 ten canonical contextual agents', () => {
  beforeEach(async () => {
    state.store = new InMemoryTrustStore();
    state.disabled = '';
    for (const type of RECORD_TYPES)
      await state.store.append(type.collection, {
        id: type.id,
        workspaceId: 'workspace',
        status: 'DRAFT',
        matched: false,
        title: type.title,
      });
  });
  it('derives findings for all ten from authorized records without mutating protected state', async () => {
    const before = JSON.stringify(
      await state.store.list('paymentInstructions'),
    );
    const findings = await contextualAssistance(
      context,
      RECORD_TYPES.map((type) => type.permissionKey),
    );
    expect(new Set(findings.map((row) => row.agentId))).toEqual(
      new Set(CONTEXTUAL_AGENTS.map((agent) => agent.id)),
    );
    expect(CONTEXTUAL_AGENTS).toHaveLength(10);
    expect(JSON.stringify(await state.store.list('paymentInstructions'))).toBe(
      before,
    );
    expect(await state.store.list('auditRecords')).toEqual([]);
  });
  it('excludes other workspace and tenant records before model candidates can be built', async () => {
    await state.store.append('agreements', {
      id: 'other-workspace',
      workspaceId: 'other',
      tenantId: 'tenant',
      status: 'DRAFT',
    });
    await state.store.append('agreements', {
      id: 'other-tenant',
      workspaceId: 'workspace',
      tenantId: 'other',
      status: 'DRAFT',
    });
    const findings = await contextualAssistance(context, ['contracts:read']);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.map((f) => f.recordId)).not.toContain('other-workspace');
    expect(findings.map((f) => f.recordId)).not.toContain('other-tenant');
    expect(findings.every((f) => f.signal === 'reconciliation-unmatched')).toBe(
      true,
    );
  });
  it('reveals no records without read permission and respects a disabled agent policy', async () => {
    expect(await contextualAssistance(context, [])).toEqual([]);
    state.disabled = 'settlement';
    expect(
      (
        await contextualAssistance(
          context,
          RECORD_TYPES.map((type) => type.permissionKey),
        )
      ).some((row) => row.agentId === 'settlement'),
    ).toBe(false);
  });
});
