import { createHash } from 'node:crypto';
import type { RequestContext, TrustPersistence } from '@assurapay/shared';
import { requireActiveWorkspace } from '@assurapay/shared';

export type ProviderEvent = {
  id: string; tenantId: string; workspaceId: string; provider: 'paystack' | 'resend'; eventKey: string;
  eventType: string; subjectReference: string; payloadDigest: string; status: 'RECEIVED' | 'PROCESSED' | 'DEAD_LETTERED'; receivedAt: string; processedAt?: string;
  attempts?: number; nextAttemptAt?: string; failureCode?: string;
};
export function providerRecordId(value: string): string {
  const hash = createHash('sha256').update(value).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

/** Append before acknowledging; a duplicate has to match the original semantic event. */
export async function receiveProviderEvent(store: TrustPersistence, input: Omit<ProviderEvent, 'id' | 'status' | 'receivedAt'>) {
  const id = providerRecordId(`${input.workspaceId}:${input.provider}:${input.eventKey}`);
  const existing = (await store.list<ProviderEvent>('providerEvents')).find((row) => row.workspaceId === input.workspaceId && row.id === id);
  if (existing) {
    if (existing.payloadDigest !== input.payloadDigest) throw new Error('PROVIDER_EVENT_PAYLOAD_MISMATCH');
    return { event: existing, duplicate: true };
  }
  const event: ProviderEvent = { ...input, id, status: 'RECEIVED', receivedAt: new Date().toISOString() };
  try {
    await store.transaction(async (tx) => {
      await tx.append('providerEvents', event);
      await tx.audit({ actorId: 'provider-' + input.provider, tenantId: input.tenantId, workspaceId: input.workspaceId, eventType: 'ProviderEventReceived', aggregateType: 'ProviderEvent', aggregateId: id, correlationId: id, metadata: { provider: input.provider, eventType: input.eventType } });
      await tx.emit({ tenantId: input.tenantId, workspaceId: input.workspaceId, eventType: 'ProviderEventReceived', aggregateType: 'ProviderEvent', aggregateId: id, eventVersion: 1, correlationId: id, payload: { providerEventId: id } });
    });
  } catch (error) {
    if ((error as { code?: string }).code !== 'PERSISTENCE_DUPLICATE_RECORD') throw error;
    const winner = (await store.list<ProviderEvent>('providerEvents')).find((row) => row.workspaceId === input.workspaceId && row.id === id);
    if (!winner || winner.payloadDigest !== input.payloadDigest) throw new Error('PROVIDER_EVENT_PAYLOAD_MISMATCH');
    return { event: winner, duplicate: true };
  }
  return { event, duplicate: false };
}

/** An unavailable provider must not strand unrelated callbacks or notification delivery. */
export async function drainProviderInbox(store: TrustPersistence, context: RequestContext, handle: (event: ProviderEvent) => Promise<void>, clock = new Date()): Promise<{ nextDueAt?: string }> {
  requireActiveWorkspace(context);
  const pending = (await store.list<ProviderEvent>('providerEvents')).filter((row) => row.workspaceId === context.activeWorkspaceId && row.status === 'RECEIVED');
  for (const event of pending) {
    if (event.nextAttemptAt && Date.parse(event.nextAttemptAt) > clock.getTime()) continue;
    try {
      await handle(event);
      await store.transaction(async (tx) => {
        await tx.replace('providerEvents', { ...event, status: 'PROCESSED', processedAt: clock.toISOString(), nextAttemptAt: undefined, failureCode: undefined });
        await tx.audit({ actorId: context.actorUserId, tenantId: context.tenantId, workspaceId: context.activeWorkspaceId, eventType: 'ProviderEventProcessed', aggregateType: 'ProviderEvent', aggregateId: event.id, correlationId: event.id, metadata: { provider: event.provider, eventType: event.eventType } });
      });
    } catch (error) {
      const attempts = (event.attempts ?? 0) + 1;
      const message = error instanceof Error ? error.message : '';
      const failureCode = /^[A-Z][A-Z0-9_]{0,100}$/.test(message) ? message : 'PROVIDER_EVENT_PROCESSING_FAILED';
      await store.transaction(async (tx) => {
        await tx.replace('providerEvents', { ...event, attempts, failureCode, status: attempts >= 5 ? 'DEAD_LETTERED' : 'RECEIVED', nextAttemptAt: attempts >= 5 ? undefined : new Date(clock.getTime() + Math.min(30 * 2 ** (attempts - 1), 600) * 1000).toISOString() });
        await tx.audit({ actorId: context.actorUserId, tenantId: context.tenantId, workspaceId: context.activeWorkspaceId, eventType: attempts >= 5 ? 'ProviderEventDeadLettered' : 'ProviderEventRetryScheduled', aggregateType: 'ProviderEvent', aggregateId: event.id, correlationId: event.id, metadata: { provider: event.provider, attempts, failureCode } });
      });
    }
  }
  const due = (await store.list<ProviderEvent>('providerEvents')).filter((event) => event.workspaceId === context.activeWorkspaceId && event.status === 'RECEIVED' && event.nextAttemptAt).map((event) => event.nextAttemptAt!).sort();
  return { nextDueAt: due[0] };
}

/** The worker only observes provider outcomes. It never approves work or authorizes money. */
export async function processProviderEvents(context: RequestContext): Promise<{ nextDueAt?: string }> {
  requireActiveWorkspace(context);
  const { trustStore } = await import('./persistence');
  const { treasury } = await import('./trust-app');
  const { PaystackAdapter } = await import('@assurapay/settlement-execution');
  const adapter = new PaystackAdapter(() => process.env);
  return drainProviderInbox(trustStore, context, async (event) => {
    if (event.provider === 'paystack' && event.eventType === 'charge.success') {
      const operation = (await trustStore.list<{ workspaceId: string; operation: string; reference?: string; amountMinor?: number; currency?: string }>('providerOperations')).find((row) => row.workspaceId === context.activeWorkspaceId && row.operation === 'collections' && row.reference === event.subjectReference);
      if (!operation?.amountMinor || !operation.currency) throw new Error('PROVIDER_EVENT_COLLECTION_NOT_FOUND');
      const verified = await adapter.verifyCollection(event.subjectReference, { amountMinor: operation.amountMinor, currency: operation.currency });
      if (verified.status !== 'success') throw new Error('PROVIDER_COLLECTION_NOT_CONFIRMED');
      // A verified collection is not evidence of legally segregated institutional custody.
    }
    if (event.provider === 'paystack' && event.eventType.startsWith('transfer.')) {
      const instructions = await trustStore.list<import('@assurapay/settlement-execution').PaymentInstruction>('paymentInstructions');
      const instruction = instructions.find((row) => row.workspaceId === context.activeWorkspaceId && row.providerKey === 'paystack' && row.providerReference === event.subjectReference);
      if (!instruction) throw new Error('PROVIDER_EVENT_INSTRUCTION_NOT_FOUND');
      const verified = await adapter.verifyTransfer(event.subjectReference);
      if (verified.amount !== instruction.amountMinor || verified.currency !== instruction.currency) throw new Error('PROVIDER_EVENT_AMOUNT_MISMATCH');
      if (instruction.status === 'SUBMITTED') await treasury.payments.refreshStatus(context, instruction.id);
      else if (instruction.status === 'SETTLED' && verified.status === 'reversed') await treasury.payments.reverse(context, { id: instruction.id, reason: 'Provider-confirmed transfer reversal' });
    }
    if (event.provider === 'resend') {
      const statuses: Record<string, string> = { 'email.delivered': 'DELIVERED', 'email.bounced': 'BOUNCED', 'email.complained': 'COMPLAINED', 'email.delivery_delayed': 'DELAYED', 'email.failed': 'FAILED' };
      const notification = (await trustStore.list<{ id: string; workspaceId: string; providerMessageId?: string; deliveryStatus?: string }>('notifications')).find((row) => row.workspaceId === context.activeWorkspaceId && row.providerMessageId === event.subjectReference);
      if (!notification) throw new Error('PROVIDER_EVENT_NOTIFICATION_NOT_FOUND');
      // Terminal delivery evidence cannot be undone by a late delay event.
      if (statuses[event.eventType] && !(['BOUNCED', 'COMPLAINED', 'FAILED'].includes(notification.deliveryStatus ?? '') || (notification.deliveryStatus === 'DELIVERED' && event.eventType === 'email.delivery_delayed')))
        await trustStore.replace('notifications', { ...notification, deliveryStatus: statuses[event.eventType] });
    }
  });
}
