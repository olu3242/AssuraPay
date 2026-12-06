import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { receiveProviderEvent, drainProviderInbox, type ProviderEvent } from './provider-events';
import type { RequestContext } from '@assurapay/shared';

describe('durable provider event inbox', () => {
  const event = { tenantId: 'tenant', workspaceId: 'workspace', provider: 'paystack' as const, eventKey: 'transfer.success:reference', eventType: 'transfer.success', subjectReference: 'reference', payloadDigest: 'verified-raw-digest' };
  it('deduplicates deliveries and appends one audit and worker signal', async () => {
    const store = new InMemoryTrustStore();
    expect((await receiveProviderEvent(store, event)).duplicate).toBe(false);
    expect((await receiveProviderEvent(store, event)).duplicate).toBe(true);
    expect(await store.list('providerEvents')).toHaveLength(1);
    expect(await store.list('auditRecords')).toHaveLength(1);
    expect(await store.list('outboxEvents')).toHaveLength(1);
  });
  it('refuses payload drift under an already accepted event key', async () => {
    const store = new InMemoryTrustStore();
    await receiveProviderEvent(store, event);
    await expect(receiveProviderEvent(store, { ...event, payloadDigest: 'different' })).rejects.toThrow('PROVIDER_EVENT_PAYLOAD_MISMATCH');
  });
  it('keeps separate workspaces independent', async () => {
    const store = new InMemoryTrustStore();
    await receiveProviderEvent(store, event);
    await receiveProviderEvent(store, { ...event, workspaceId: 'other-workspace' });
    expect(await store.list('providerEvents')).toHaveLength(2);
  });
  it('continues after an outage and durably schedules only the failed callback', async () => {
    const store = new InMemoryTrustStore();
    const context: RequestContext = { actorUserId: 'worker', sessionId: 'session', identityAssuranceLevel: 'IAL1_BASIC', tenantId: 'tenant', activeWorkspaceId: 'workspace', memberships: ['workspace'], correlationId: 'inbox' };
    await receiveProviderEvent(store, event);
    await receiveProviderEvent(store, { ...event, eventKey: 'next-event' });
    const clock = new Date('2026-12-04T10:00:00Z');
    let handled = 0;
    const handle = async (item: ProviderEvent) => { handled++; if (item.eventKey === event.eventKey) throw new Error('PAYSTACK_UNAVAILABLE'); };
    expect(await drainProviderInbox(store, context, handle, clock)).toEqual({ nextDueAt: '2026-12-04T10:00:30.000Z' });
    expect(handled).toBe(2);
    expect((await store.list<ProviderEvent>('providerEvents')).map((row) => row.status)).toEqual(['RECEIVED', 'PROCESSED']);
    await drainProviderInbox(store, context, handle, clock);
    expect(handled).toBe(2);
    for (let attempt = 1; attempt <= 4; attempt++) await drainProviderInbox(store, context, handle, new Date(clock.getTime() + attempt * 600_000));
    const failed = (await store.list<ProviderEvent>('providerEvents'))[0];
    expect(failed).toMatchObject({ status: 'DEAD_LETTERED', attempts: 5, failureCode: 'PAYSTACK_UNAVAILABLE' });
    expect(failed.nextAttemptAt).toBeUndefined();
    expect(await drainProviderInbox(store, context, handle, new Date(clock.getTime() + 9_000_000))).toEqual({ nextDueAt: undefined });
    expect(handled).toBe(6);
  });
});
