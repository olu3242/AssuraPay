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
const context: RequestContext = {
  actorUserId: 'owner',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  sessionId: 'session',
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'advice',
};
describe('invitation guidance uses the canonical governed assistant surface', () => {
  beforeEach(async () => {
    state.store = new InMemoryTrustStore();
    state.disabled = '';
    for (const [id, workspaceId, initiatorId] of [
      ['visible', 'workspace', 'owner'],
      ['other-workspace', 'other', 'owner'],
      ['other-actor', 'workspace', 'other'],
    ])
      await state.store.append('invitations', {
        id,
        purpose: 'COUNTERPARTY',
        workspaceId,
        tenantId: 'tenant',
        initiatorId,
        status: 'PENDING',
        proposedRole: 'SELLER',
        contractId: id,
        documentVersionId: 'version',
        documentHash: 'digest',
        recipientHash: 'opaque-fingerprint',
        expiresAt: '2026-01-01',
      });
  });
  it('exposes only the initiating actor’s authorized invitation to the six advisory agents', async () => {
    const findings = await contextualAssistance(context, ['contracts:read']);
    expect(findings).toHaveLength(6);
    expect(new Set(findings.map((row) => row.agentId))).toEqual(
      new Set([
        'atlas',
        'coordinator',
        'risk',
        'advisor',
        'validation',
        'analytics',
      ]),
    );
    expect(
      findings.every(
        (row) => row.recordId === 'visible' && row.href === '/invitations',
      ),
    ).toBe(true);
    expect(JSON.stringify(findings)).not.toContain('opaque-fingerprint');
    expect(await state.store.list('agreementAcceptances')).toEqual([]);
  });
  it('honors permissions and the effective agent policy without taking protected actions', async () => {
    expect(await contextualAssistance(context, [])).toEqual([]);
    state.disabled = 'coordinator';
    expect(
      (await contextualAssistance(context, ['contracts:read'])).some(
        (row) => row.agentId === 'coordinator',
      ),
    ).toBe(false);
    expect(await state.store.list('invitationClaims')).toEqual([]);
  });
});
