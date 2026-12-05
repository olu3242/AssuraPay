import { describe, expect, it } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { NotificationEngine } from './index';
import {
  createRecordingTransport,
  unconfiguredEmailTransport,
} from './transport';
import { createResendTransport } from './resend-transport';
const scope = {
  tenantId: 'tenant',
  workspaceId: 'workspace',
  actorId: 'buyer',
  correlationId: 'test',
};
const notice = {
  invitationId: 'invitation',
  generation: 1,
  channel: 'EMAIL' as const,
  recipientMasked: 's***@example.com',
  recipientFingerprint: 'opaque-fingerprint',
};
describe('transactional invitation delivery reuses the notification queue', () => {
  it('queues sender state notifications once and requires actual provider submission evidence', async () => {
    const store = new InMemoryTrustStore(),
      transport = createRecordingTransport(),
      engine = new NotificationEngine(store, transport);
    await store.append('identities', {
      id: 'buyer',
      email: 'buyer@example.com',
      status: 'ACTIVE',
      emailVerifiedAt: '2026-12-01',
    });
    await engine.queueInvitationStatus(
      scope,
      'buyer',
      'invitation:1',
      'AGREEMENT_ACCEPTED',
    );
    await engine.queueInvitationStatus(
      scope,
      'buyer',
      'invitation:1',
      'AGREEMENT_ACCEPTED',
    );
    expect(await store.list('notifications')).toHaveLength(1);
    expect(await engine.deliverForEvent(scope, 'invitation')).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(transport.sent[0].body).toContain('AGREEMENT_ACCEPTED');
    expect(
      (
        await store.list<{ status: string; deliveryStatus?: string }>(
          'notifications',
        )
      )[0],
    ).toMatchObject({ status: 'SENT' });
    expect(
      (await store.list<{ deliveryStatus?: string }>('notifications'))[0]
        .deliveryStatus,
    ).toBeUndefined();
  });
  it('deduplicates queue entries and records submission without inventing delivery', async () => {
    const store = new InMemoryTrustStore(),
      transport = createRecordingTransport();
    const engine = new NotificationEngine(store, transport, {
      resolve: async () => ({
        to: 'seller@example.com',
        subject: 'AssuraPay invitation',
        body: 'Secure review link',
      }),
    });
    await engine.queueInvitation(scope, notice);
    await engine.queueInvitation(scope, notice);
    const delivery = await engine.deliverForEvent(scope, 'invitation');
    expect(delivery).toEqual({ sent: 1, failed: 0 });
    expect(transport.sent).toHaveLength(1);
    const records = await store.list<{
      status: string;
      deliveryStatus?: string;
      body: string;
    }>('notifications');
    expect(records).toHaveLength(1);
    expect(records[0].status).toBe('SENT');
    expect(records[0].deliveryStatus).toBeUndefined();
    expect(records[0].body).not.toContain('Secure review link');
  });
  it('keeps SMS unconfigured and recoverable rather than marking a message sent', async () => {
    const store = new InMemoryTrustStore(),
      engine = new NotificationEngine(store, unconfiguredEmailTransport, {
        resolve: async () => ({
          to: '+2348012345678',
          subject: 'Invitation',
          body: 'Verify your contact',
        }),
      });
    await engine.queueInvitation(scope, { ...notice, channel: 'SMS' });
    expect(await engine.deliverForEvent(scope, 'invitation')).toEqual({
      sent: 0,
      failed: 1,
    });
    const record = (
      await store.list<{
        status: string;
        failureReason: string;
        attempts: number;
      }>('notifications')
    )[0];
    expect(record.status).toBe('FAILED');
    expect(record.failureReason).toBe('SMS_PROVIDER_NOT_CONFIGURED');
    expect(record.attempts).toBe(0);
  });
  it('suppresses revoked invitations and known bounce/complaint destinations', async () => {
    const store = new InMemoryTrustStore(),
      transport = createRecordingTransport();
    const engine = new NotificationEngine(store, transport, {
      resolve: async () => {
        throw Error('INVITATION_CLOSED');
      },
    });
    await engine.queueInvitation(scope, notice);
    expect(await engine.deliverForEvent(scope, 'invitation')).toEqual({
      sent: 0,
      failed: 0,
    });
    expect(transport.sent).toEqual([]);
    const first = (await store.list<{ id: string }>('notifications'))[0];
    await store.replace('notifications', {
      ...first,
      workspaceId: 'workspace',
      deliveryStatus: 'COMPLAINED',
      invitationNotice: notice,
    });
    await engine.queueInvitation(scope, { ...notice, generation: 2 });
    expect(
      (await store.list<{ status: string }>('notifications'))[1].status,
    ).toBe('SUPPRESSED');
  });
  it('renders the secure invitation action rather than directing an unregistered recipient to approvals', async () => {
    let payload: Record<string, unknown> = {};
    const transport = createResendTransport(
      {
        RESEND_API_KEY: 're_synthetic_invitation_test',
        EMAIL_FROM: 'AssuraPay <test@example.com>',
        APP_BASE_URL: 'https://assurapay.example',
      },
      async (_url, input) => {
        payload = JSON.parse(input!.body as string);
        return Response.json({ id: 'provider-test-id' });
      },
    );
    await transport.send({
      to: 'seller@example.com',
      subject: 'Review invitation',
      body: 'No protected terms.',
      idempotencyKey: 'invitation-1',
      actionUrl: 'https://assurapay.example/invitations/claim#recipient-bound',
    });
    expect(payload.html).toContain('/invitations/claim#recipient-bound');
    expect(payload.html).not.toContain('/approvals');
    expect(payload.html).toContain('Review invitation');
  });
});
