import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { PermissionService } from '@assurapay/permissions';
import type { RequestContext } from '@assurapay/shared';
import { readOperations, OPERATION_READ_KEYS } from './operational-reads';
const context: RequestContext = {
  actorUserId: 'operator',
  sessionId: 'session',
  tenantId: 'tenant',
  activeWorkspaceId: 'workspace',
  memberships: ['workspace'],
  identityAssuranceLevel: 'IAL1_BASIC',
  correlationId: 'operations-test',
};
describe('authoritative operational observations', () => {
  it('does not read restricted collections or report absent authority as zero', async () => {
    const store = new InMemoryTrustStore();
    const list = vi.spyOn(store, 'list');
    const snapshot = await readOperations(
      store,
      context,
      new Set(['flow-relay:read']),
    );
    expect(snapshot.coverage.payments).toBe('RESTRICTED');
    expect(snapshot.metrics.failedPayments).toBeUndefined();
    expect(list.mock.calls.map((call) => call[0])).toEqual(['notifications']);
    expect(snapshot.providerConnectivity).toBe('NOT_PROBED');
  });
  it('derives exceptions only from the active tenant and workspace and discloses no payloads', async () => {
    const store = new InMemoryTrustStore();
    for (const [collection, record] of [
      ['flowInstances', { id: 'failed-flow', state: 'FAILED' }],
      [
        'providerEvents',
        {
          id: 'dead-event',
          status: 'DEAD_LETTERED',
          subjectReference: 'private-provider-reference',
        },
      ],
      [
        'notifications',
        {
          id: 'notice',
          status: 'FAILED',
          body: 'private body',
          recipientMasked: 'private address',
        },
      ],
      [
        'paymentInstructions',
        {
          id: 'settlement',
          status: 'SETTLED',
          amountMinor: 5000,
          currency: 'NGN',
        },
      ],
      [
        'reconciliationRecords',
        {
          id: 'difference',
          paymentInstructionId: 'settlement',
          matched: false,
          recordedAmountMinor: 5000,
          providerReportedAmountMinor: 4000,
          currency: 'NGN',
        },
      ],
    ] as const)
      await store.append(collection, {
        ...record,
        workspaceId: 'workspace',
        tenantId: 'tenant',
      });
    await store.append('paymentInstructions', {
      id: 'other-tenant',
      tenantId: 'other',
      workspaceId: 'workspace',
      status: 'FAILED',
    });
    await store.append('paymentInstructions', {
      id: 'other-workspace',
      tenantId: 'tenant',
      workspaceId: 'other',
      status: 'FAILED',
    });
    const snapshot = await readOperations(
      store,
      context,
      new Set(OPERATION_READ_KEYS),
    );
    expect(snapshot.metrics).toMatchObject({
      failedFlows: 1,
      providerEventsDeadLettered: 1,
      notificationsFailed: 1,
      failedPayments: 0,
      reconciliationExceptions: 1,
      settlementsAwaitingReconciliation: 1,
    });
    expect(snapshot.alerts.map((alert) => alert.code)).toContain(
      'RECONCILIATION_DIFFERENCE',
    );
    expect(JSON.stringify(snapshot)).not.toMatch(
      /private|other-tenant|other-workspace/,
    );
  });
  it('requires an exact amount and currency match rather than an arbitrary matched row', async () => {
    const store = new InMemoryTrustStore();
    await store.append('paymentInstructions', {
      id: 'payment',
      workspaceId: 'workspace',
      status: 'SETTLED',
      amountMinor: 500,
      currency: 'NGN',
    });
    await store.append('reconciliationRecords', {
      id: 'recon',
      workspaceId: 'workspace',
      paymentInstructionId: 'payment',
      matched: true,
      recordedAmountMinor: 500,
      providerReportedAmountMinor: 500,
      currency: 'USD',
    });
    expect(
      (await readOperations(store, context, new Set(OPERATION_READ_KEYS)))
        .metrics.settlementsAwaitingReconciliation,
    ).toBe(1);
    await store.replace('reconciliationRecords', {
      id: 'recon',
      workspaceId: 'workspace',
      paymentInstructionId: 'payment',
      matched: true,
      recordedAmountMinor: 500,
      providerReportedAmountMinor: 500,
      currency: 'NGN',
    });
    expect(
      (await readOperations(store, context, new Set(OPERATION_READ_KEYS)))
        .metrics.settlementsAwaitingReconciliation,
    ).toBe(0);
  });
  it('refuses workspace totals from a record-scoped financial read grant', async () => {
    const store = new InMemoryTrustStore();
    const permissions = new PermissionService(store);
    await store.append('permissionGrants', {
      id: 'scoped',
      workspaceId: 'workspace',
      userId: 'operator',
      permissionKey: 'payment-instructions:read',
      effect: 'ALLOW',
      effectiveFrom: '2020-01-01T00:00:00Z',
      scopeId: 'one-payment',
    });
    const decisions = await Promise.all(
      OPERATION_READ_KEYS.map((key) => permissions.evaluate(context, key)),
    );
    const snapshot = await readOperations(
      store,
      context,
      new Set(
        decisions
          .filter((decision) => decision.allowed)
          .map((decision) => decision.permissionKey),
      ),
    );
    expect(snapshot.coverage.payments).toBe('RESTRICTED');
  });
  it('refuses a caller with no active workspace', async () => {
    await expect(
      readOperations(
        new InMemoryTrustStore(),
        { ...context, activeWorkspaceId: undefined },
        new Set(OPERATION_READ_KEYS),
      ),
    ).rejects.toThrow();
  });
});
