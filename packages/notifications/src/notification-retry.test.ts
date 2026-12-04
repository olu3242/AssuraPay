import { describe, expect, it, vi } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import type { RequestContext } from '@assurapay/shared';
import { NotificationEngine, NotificationDeliveryError, createResendTransport, type NotificationRecord } from './index';

const context: RequestContext = { actorUserId: 'operator', sessionId: 'session', identityAssuranceLevel: 'IAL1_BASIC', activeWorkspaceId: 'workspace', tenantId: 'tenant', memberships: ['workspace'], correlationId: 'retry' };
async function seed() {
  const store = new InMemoryTrustStore();
  await store.append('identities', { id: 'recipient', email: 'recipient@example.test', displayName: 'Recipient', status: 'ACTIVE', emailVerifiedAt: '2026-01-01' });
  await store.append('notifications', { id: 'notification', workspaceId: 'workspace', recipientIdentityId: 'recipient', status: 'PENDING', attempts: 0, subject: 'Review waiting', body: 'Open AssuraPay', correlationId: 'retry' });
  return store;
}

describe('bounded notification recovery', () => {
  it('backs off transient failures and reuses the provider deduplication key', async () => {
    const store = await seed();
    const send = vi.fn().mockRejectedValueOnce(new NotificationDeliveryError('RESEND_UNAVAILABLE', true)).mockResolvedValue({ providerMessageId: 'accepted' });
    const engine = new NotificationEngine(store, { id: 'resend', send });
    const clock = new Date('2026-12-04T00:00:00Z');
    expect(await engine.deliverPending(context, clock)).toEqual({ sent: 0, failed: 1 });
    expect(await engine.deliverPending(context, clock)).toEqual({ sent: 0, failed: 0 });
    expect(await engine.deliverPending(context, new Date(clock.getTime() + 30_000))).toEqual({ sent: 1, failed: 0 });
    expect(send.mock.calls.map(([message]) => message.idempotencyKey)).toEqual(['notification', 'notification']);
  });
  it('does not retry permanent rejection or send after an identity is suspended', async () => {
    const store = await seed();
    const send = vi.fn().mockRejectedValue(new NotificationDeliveryError('RESEND_DELIVERY_REJECTED', false));
    const engine = new NotificationEngine(store, { id: 'resend', send });
    await engine.deliverPending(context);
    await engine.deliverPending(context, new Date(Date.now() + 100_000));
    expect(send).toHaveBeenCalledTimes(1);
    const notification = (await store.list<NotificationRecord>('notifications'))[0];
    await store.replace('notifications', { ...notification, status: 'PENDING' });
    await store.replace('identities', { id: 'recipient', status: 'SUSPENDED', email: 'recipient@example.test', emailVerifiedAt: '2026-01-01' });
    await engine.deliverPending(context);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('stops after five attempts', async () => {
    const store = await seed();
    const send = vi.fn().mockRejectedValue(new NotificationDeliveryError('RESEND_UNAVAILABLE', true));
    const engine = new NotificationEngine(store, { id: 'resend', send });
    for (let index = 0; index < 7; index++) await engine.deliverPending(context, new Date(Date.now() + index * 600_000));
    expect(send).toHaveBeenCalledTimes(5);
  });
});

describe('Resend adapter', () => {
  it('sends escaped branded content, stable idempotency and a verified sender configuration', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'resend-message' }));
    const adapter = createResendTransport({ RESEND_API_KEY: 're_contract_test', EMAIL_FROM: 'AssuraPay <alerts@example.test>' }, transport);
    expect(await adapter.send({ to: 'recipient@example.test', subject: '<review>', body: '<script>unsafe</script>', idempotencyKey: 'notification' })).toEqual({ providerMessageId: 'resend-message' });
    const options = transport.mock.calls[0][1]!;
    expect(options.headers).toMatchObject({ 'Idempotency-Key': 'notification' });
    const body = JSON.parse(options.body as string);
    expect(body.html).toContain('&lt;script&gt;');
    expect(body.html).not.toContain('<script>');
  });
});
