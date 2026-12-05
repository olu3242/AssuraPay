import { createHash, randomUUID } from 'node:crypto';
import type { RequestContext, TrustPersistence } from '@assurapay/shared';
import { requireActiveWorkspace } from '@assurapay/shared';

export * from './flow-notifications';
export * from './templates';
export * from './transport';
export * from './resend-transport';
export * from './resend-webhook';
export * from './smtp-transport';
export * from './sms-transport';
import {
  unconfiguredSmsTransport,
  type InvitationNotification,
  type InvitationNotificationScope,
  type InvitationNotificationOptions,
} from './sms-transport';

import {
  NOTIFICATION_TEMPLATES,
  renderTemplate,
  type NotificationTemplateId,
} from './templates';
import type { NotificationTransport } from './transport';
import { NotificationDeliveryError } from './resend-transport';

/**
 * Engine 09 — Notification & Communication, for the email channel.
 *
 * `docs/ENGINE_CATALOG.md` marked this engine **Deferred**, and the gap was not academic. The
 * canonical flow's `enhanced-approval` step raises a `RELEASE_APPROVER` human task — the decision
 * that gates releasing money — and nobody was told. A journey reached `WAITING_HUMAN` and sat there
 * silently, indefinitely, waiting for someone who had no way of knowing. `IdentityVerificationChannel`
 * already names `NOTIFICATION_ENGINE` as the channel it would use and refuses to start if a
 * deployment picks it, because the engine did not exist.
 *
 * ## What this is, and what it is not
 *
 * The catalog row covers email, SMS, WhatsApp, push, in-app, webhooks and delivery evidence. This
 * implements **email and delivery evidence**. The other channels stay deferred and the row says so,
 * because an engine that claimed six channels and shipped one would be a worse lie than the
 * `Deferred` it replaces.
 *
 * ## Raising is separated from delivering, deliberately
 *
 * `raise` writes a durable `PENDING` record inside the governed store and audits it. `deliverPending`
 * is what talks to a transport. Two consequences, both wanted: a transport outage loses nothing,
 * because the obligation to notify is already durable; and a transport outage cannot block the flow,
 * because advancing a journey never waits on an SMTP connection. The flow's correctness does not
 * depend on an email arriving.
 *
 * ## Addresses are resolved at send time, never stored
 *
 * A notification record keeps the **recipient's identity id** and a masked address for evidence
 * (`j***@example.com`). The real address is read from the identity when the transport is called and
 * never persisted on the notification. Per CLAUDE.md's trust-foundation boundary, sensitive values
 * are tokenized or masked; an append-only notification log holding thousands of plaintext addresses
 * would be a standing disclosure risk for no benefit, since the identity already holds the address.
 *
 * ## Only verified addresses
 *
 * A notification to an unverified address is personal data sent somewhere nobody proved they
 * control. The engine refuses it and records `SUPPRESSED` with a reason, which is auditable — rather
 * than silently skipping, which would look identical to having no recipients.
 */

export type NotificationChannel = 'EMAIL' | 'SMS';

export type NotificationStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SUPPRESSED';

export type NotificationRecord = {
  invitationNotice?: InvitationNotification;
  deliveryStatus?: string;
  id: string;
  workspaceId: string;
  tenantId?: string;
  channel: NotificationChannel;
  /** The identity to notify. The address itself is resolved at send time. */
  recipientIdentityId: string;
  /** Masked, for evidence a human can read without exposing the address. */
  recipientMasked: string;
  templateId: NotificationTemplateId;
  /** Recorded so a message can be explained later rather than guessed at. */
  templateVersion: number;
  subject: string;
  body: string;
  /** What the notification is about, so evidence ties to the journey. */
  subjectType: string;
  subjectId: string;
  /** Unique per workspace. The whole idempotency story. */
  idempotencyKey: string;
  status: NotificationStatus;
  attempts: number;
  transportId?: string;
  providerMessageId?: string;
  failureReason?: string;
  correlationId: string;
  createdAt: string;
  sentAt?: string;
  lastAttemptAt?: string;
  nextAttemptAt?: string;
};

export type NotificationErrorCode =
  | 'NOTIFICATION_RECIPIENT_NOT_FOUND'
  | 'NOTIFICATION_TEMPLATE_UNKNOWN'
  | 'NOTIFICATION_TRANSPORT_NOT_CONFIGURED';

export class NotificationError extends Error {
  constructor(
    readonly code: NotificationErrorCode,
    detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'NotificationError';
  }
}

/** The fields the engine needs from an identity. Structural, so it need not import Engine 01. */
type NotifiableIdentity = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  emailVerifiedAt?: string;
};

/**
 * Masks an address for the evidence record.
 *
 * Keeps the first character of the local part and the whole domain. The domain is deliberately not
 * masked: "which organisation was told" is the question an auditor actually asks, and it is not the
 * part that identifies a person.
 */
export function maskAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const head = local.slice(0, 1);
  return `${head}${'*'.repeat(Math.max(2, local.length - 1))}@${domain}`;
}

function timestamp(): string {
  return new Date().toISOString();
}

export class NotificationEngine {
  constructor(
    private readonly store: TrustPersistence,
    private readonly transport: NotificationTransport,
    private readonly invitationOptions?: InvitationNotificationOptions,
  ) {}

  using(store: TrustPersistence) {
    return new NotificationEngine(
      store,
      this.transport,
      this.invitationOptions,
    );
  }
  async queueInvitationStatus(
    scope: InvitationNotificationScope,
    recipientIdentityId: string,
    reference: string,
    state: string,
  ) {
    const identity = await this.identity(recipientIdentityId);
    if (!identity)
      throw new NotificationError('NOTIFICATION_RECIPIENT_NOT_FOUND');
    const id = createHash('sha256')
      .update(scope.workspaceId + ':' + reference + ':' + state)
      .digest('hex');
    if (
      (await this.store.list<NotificationRecord>('notifications')).some(
        (row) => row.id === id,
      )
    )
      return;
    const rendered = renderTemplate('counterparty-invitation-status', {
      reference,
      state,
    });
    const suppression = this.suppressionFor(identity);
    await this.store.append('notifications', {
      id,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      channel: 'EMAIL',
      recipientIdentityId,
      recipientMasked: maskAddress(identity.email),
      templateId: 'counterparty-invitation-status',
      templateVersion: 1,
      ...rendered,
      subjectType: 'CounterpartyInvitation',
      subjectId: reference.split(':')[0],
      idempotencyKey: id,
      status: suppression ? 'SUPPRESSED' : 'PENDING',
      failureReason: suppression,
      attempts: 0,
      correlationId: scope.correlationId,
      createdAt: timestamp(),
    });
    await this.store.audit({
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      actorId: scope.actorId,
      eventType: 'InvitationStatusNotificationQueued',
      aggregateType: 'Notification',
      aggregateId: id,
      correlationId: scope.correlationId,
      metadata: { state, reference },
    });
  }
  /**
   * Records the obligation to notify someone, exactly once.
   *
   * Idempotent on `idempotencyKey` within the workspace, so a dispatcher that runs every minute
   * raises one email rather than one per minute. The key is the caller's to choose and should name
   * the thing that happened — `flow:{id}:SUSPENDED`, not a timestamp — so the same event cannot
   * produce two.
   */
  async raise(
    context: RequestContext,
    input: {
      recipientIdentityId: string;
      templateId: NotificationTemplateId;
      variables: Record<string, string>;
      subjectType: string;
      subjectId: string;
      idempotencyKey: string;
    },
  ): Promise<NotificationRecord | undefined> {
    requireActiveWorkspace(context);
    const workspaceId = context.activeWorkspaceId;

    const template = NOTIFICATION_TEMPLATES[input.templateId];
    if (!template)
      throw new NotificationError(
        'NOTIFICATION_TEMPLATE_UNKNOWN',
        input.templateId,
      );

    const existing = (
      await this.store.list<NotificationRecord>('notifications')
    ).find(
      (entry) =>
        entry.workspaceId === workspaceId &&
        entry.idempotencyKey === input.idempotencyKey,
    );
    if (existing) return undefined;

    const identity = await this.identity(input.recipientIdentityId);
    if (!identity)
      throw new NotificationError(
        'NOTIFICATION_RECIPIENT_NOT_FOUND',
        input.recipientIdentityId,
      );

    const rendered = renderTemplate(input.templateId, input.variables);
    const base = {
      id: randomUUID(),
      workspaceId,
      tenantId: context.tenantId,
      channel: 'EMAIL' as const,
      recipientIdentityId: identity.id,
      recipientMasked: maskAddress(identity.email),
      templateId: input.templateId,
      templateVersion: template.version,
      subject: rendered.subject,
      body: rendered.body,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      idempotencyKey: input.idempotencyKey,
      attempts: 0,
      correlationId: context.correlationId,
      createdAt: timestamp(),
    };

    // Suppression is recorded rather than skipped. "Nobody was emailed because the address was
    // never verified" and "nobody was emailed because there were no recipients" are different
    // facts, and only one of them is a configuration problem.
    const suppression = this.suppressionFor(identity);
    const record: NotificationRecord = suppression
      ? { ...base, status: 'SUPPRESSED', failureReason: suppression }
      : { ...base, status: 'PENDING' };

    await this.store.append('notifications', record);
    await this.store.audit({
      actorId: context.actorUserId,
      workspaceId,
      tenantId: context.tenantId,
      eventType: 'NotificationRaised',
      aggregateType: 'Notification',
      aggregateId: record.id,
      correlationId: context.correlationId,
      // The address is absent on purpose: an audit record is the last place to put one.
      metadata: {
        templateId: record.templateId,
        templateVersion: record.templateVersion,
        recipientMasked: record.recipientMasked,
        status: record.status,
        subjectType: record.subjectType,
        subjectId: record.subjectId,
      },
    });
    return record;
  }

  /**
   * Attempts delivery of every pending notification in the workspace.
   *
   * A transport failure marks the record `FAILED` with its reason and counts the attempt; it does
   * not throw, because one undeliverable address must not stop the rest of the queue. The deployment
   * with no transport configured therefore accumulates honest `FAILED` records naming
   * `NOTIFICATION_TRANSPORT_NOT_CONFIGURED`, which is the truth and is visible, rather than silence.
   */
  async deliverPending(
    context: RequestContext,
    clock = new Date(),
  ): Promise<{ sent: number; failed: number }> {
    requireActiveWorkspace(context);
    return this.deliverForEvent(
      {
        tenantId: context.tenantId,
        workspaceId: context.activeWorkspaceId,
        actorId: context.actorUserId,
        correlationId: context.correlationId,
      },
      undefined,
      clock,
    );
  }
  /** Internal notification dispatch from a verified request or committed outbox scope. */
  async deliverForEvent(
    context: InvitationNotificationScope,
    subjectId?: string,
    clock = new Date(),
  ): Promise<{ sent: number; failed: number }> {
    if (!context.tenantId || !context.workspaceId || !context.actorId)
      throw new Error('NOTIFICATION_SCOPE_REQUIRED');

    const workspaceId = context.workspaceId;

    const pending = (
      await this.store.list<NotificationRecord>('notifications')
    ).filter(
      (entry) =>
        entry.workspaceId === workspaceId &&
        (!subjectId || entry.subjectId === subjectId) &&
        (entry.status === 'PENDING' ||
          (entry.status === 'FAILED' &&
            ((entry.failureReason === 'NOTIFICATION_TRANSPORT_NOT_CONFIGURED' &&
              this.transport.id !== 'unconfigured') ||
              (entry.attempts < 5 &&
                entry.nextAttemptAt !== undefined &&
                Date.parse(entry.nextAttemptAt) <= clock.getTime())))),
    );

    let sent = 0;
    let failed = 0;
    for (const notification of pending) {
      if (notification.invitationNotice) {
        const result = await this.deliverInvitation(
          context,
          notification,
          clock,
        );
        if (result === 'sent') sent++;
        if (result === 'failed') failed++;
        continue;
      }
      const identity = await this.identity(notification.recipientIdentityId);
      const attempts =
        notification.attempts + (this.transport.id === 'unconfigured' ? 0 : 1);

      // Resend's deduplication horizon is 24 hours. Never replay an uncertain send beyond it.
      if (
        notification.lastAttemptAt &&
        clock.getTime() - Date.parse(notification.lastAttemptAt) >=
          23 * 60 * 60 * 1000
      ) {
        await this.store.replace('notifications', {
          ...notification,
          nextAttemptAt: undefined,
          failureReason: 'NOTIFICATION_REPLAY_WINDOW_EXPIRED',
        });
        failed++;
        continue;
      }

      if (identity && this.suppressionFor(identity)) {
        await this.store.replace('notifications', {
          ...notification,
          status: 'SUPPRESSED',
          failureReason: this.suppressionFor(identity),
          nextAttemptAt: undefined,
        });
        continue;
      }

      if (!identity) {
        await this.store.replace('notifications', {
          ...notification,
          status: 'FAILED',
          attempts,
          failureReason: 'NOTIFICATION_RECIPIENT_NOT_FOUND',
        });
        failed++;
        continue;
      }

      try {
        const result = await this.transport.send({
          to: identity.email,
          subject: notification.subject,
          body: notification.body,
          idempotencyKey: notification.id,
        });
        await this.store.replace('notifications', {
          ...notification,
          status: 'SENT',
          attempts,
          transportId: this.transport.id,
          providerMessageId: result.providerMessageId,
          sentAt: timestamp(),
          lastAttemptAt: clock.toISOString(),
          nextAttemptAt: undefined,
          failureReason: undefined,
        });
        await this.store.audit({
          actorId: context.actorId,
          workspaceId,
          tenantId: context.tenantId,
          eventType: 'NotificationDelivered',
          aggregateType: 'Notification',
          aggregateId: notification.id,
          correlationId: notification.correlationId,
          metadata: {
            transportId: this.transport.id,
            recipientMasked: notification.recipientMasked,
            templateId: notification.templateId,
          },
        });
        sent++;
      } catch (error) {
        const retryable =
          error instanceof NotificationDeliveryError ? error.retryable : true;
        const failureReason =
          error instanceof NotificationDeliveryError
            ? error.code
            : error instanceof Error &&
                error.message === 'NOTIFICATION_TRANSPORT_NOT_CONFIGURED'
              ? error.message
              : 'NOTIFICATION_SEND_FAILED';
        await this.store.replace('notifications', {
          ...notification,
          status: 'FAILED',
          attempts,
          transportId: this.transport.id,
          failureReason,
          lastAttemptAt:
            this.transport.id === 'unconfigured'
              ? undefined
              : (notification.lastAttemptAt ?? clock.toISOString()),
          nextAttemptAt:
            retryable && attempts < 5
              ? new Date(
                  clock.getTime() +
                    Math.min(30 * 2 ** Math.max(0, attempts - 1), 600) * 1000,
                ).toISOString()
              : undefined,
        });
        await this.store.audit({
          actorId: context.actorId,
          workspaceId,
          tenantId: context.tenantId,
          eventType: 'NotificationDeliveryFailed',
          aggregateType: 'Notification',
          aggregateId: notification.id,
          correlationId: notification.correlationId,
          metadata: {
            failureReason,
            attempts,
            retryable: retryable && attempts < 5,
          },
        });
        failed++;
      }
    }

    return { sent, failed };
  }

  /** Notifications about one subject, newest first. The delivery evidence the catalog asks for. */
  async forSubject(
    context: RequestContext,
    subjectType: string,
    subjectId: string,
  ): Promise<NotificationRecord[]> {
    requireActiveWorkspace(context);
    return (await this.store.list<NotificationRecord>('notifications'))
      .filter(
        (entry) =>
          entry.workspaceId === context.activeWorkspaceId &&
          entry.subjectType === subjectType &&
          entry.subjectId === subjectId,
      )
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  /** Restricted to transactional onboarding. No agreement terms or bearer links are persisted here. */
  async queueInvitation(
    scope: InvitationNotificationScope,
    notice: InvitationNotification,
  ): Promise<void> {
    if (!scope.tenantId || !scope.workspaceId || !scope.actorId)
      throw new Error('INVITATION_NOTIFICATION_SCOPE_REQUIRED');
    const id = createHash('sha256')
      .update(
        scope.workspaceId +
          ':' +
          notice.invitationId +
          ':' +
          notice.generation +
          ':' +
          (notice.challengeId ?? notice.reminder ?? 'initial'),
      )
      .digest('hex');
    const all = await this.store.list<NotificationRecord>('notifications');
    if (all.some((row) => row.id === id)) return;
    const suppressed = Boolean(
      notice.recipientFingerprint &&
      all.some(
        (row) =>
          row.workspaceId === scope.workspaceId &&
          row.invitationNotice?.recipientFingerprint ===
            notice.recipientFingerprint &&
          ['BOUNCED', 'COMPLAINED'].includes(row.deliveryStatus ?? ''),
      ),
    );
    const record: NotificationRecord = {
      id,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      channel: notice.channel,
      recipientIdentityId: 'invitation:' + notice.invitationId,
      recipientMasked: notice.recipientMasked,
      templateId: 'counterparty-invitation',
      templateVersion: 1,
      subject: 'Counterparty invitation',
      body: 'An expiring transactional invitation. Contact verification is required before agreement review.',
      subjectType: 'CounterpartyInvitation',
      subjectId: notice.invitationId,
      idempotencyKey: id,
      status: suppressed ? 'SUPPRESSED' : 'PENDING',
      failureReason: suppressed ? 'RECIPIENT_SUPPRESSED' : undefined,
      attempts: 0,
      correlationId: scope.correlationId,
      createdAt: timestamp(),
      invitationNotice: notice,
    };
    await this.store.append('notifications', record);
    await this.store.audit({
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      actorId: scope.actorId,
      eventType: 'InvitationNotificationQueued',
      aggregateType: 'Notification',
      aggregateId: id,
      correlationId: scope.correlationId,
      metadata: {
        channel: notice.channel,
        status: record.status,
        invitationId: notice.invitationId,
      },
    });
  }
  private async deliverInvitation(
    context: InvitationNotificationScope,
    notification: NotificationRecord,
    clock: Date,
  ): Promise<'sent' | 'failed' | 'suppressed'> {
    const notice = notification.invitationNotice!;
    const sms = this.invitationOptions?.sms ?? unconfiguredSmsTransport;
    const transportId = notice.channel === 'SMS' ? sms.id : this.transport.id;
    const attempts =
      notification.attempts + (transportId === 'unconfigured' ? 0 : 1);
    try {
      if (!this.invitationOptions)
        throw new Error('NOTIFICATION_TRANSPORT_NOT_CONFIGURED');
      if (
        notification.lastAttemptAt &&
        clock.getTime() - Date.parse(notification.lastAttemptAt) >= 23 * 3600000
      )
        throw new Error('INVITATION_REPLAY_WINDOW_EXPIRED');
      const message = await this.invitationOptions.resolve(notice);
      const receipt =
        notice.channel === 'SMS'
          ? await sms.send({
              to: message.to,
              body: message.body,
              idempotencyKey: notification.id,
            })
          : await this.transport.send({
              ...message,
              idempotencyKey: notification.id,
            });
      if (!receipt.providerMessageId)
        throw new Error('INVITATION_PROVIDER_REFERENCE_REQUIRED');
      await this.store.replace('notifications', {
        ...notification,
        status: 'SENT',
        transportId,
        providerMessageId: receipt.providerMessageId,
        attempts,
        sentAt: clock.toISOString(),
        lastAttemptAt: clock.toISOString(),
        failureReason: undefined,
        nextAttemptAt: undefined,
      });
      await this.store.audit({
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
        actorId: context.actorId,
        eventType: 'InvitationNotificationSubmitted',
        aggregateType: 'Notification',
        aggregateId: notification.id,
        correlationId: notification.correlationId,
        metadata: { transportId, attempts },
      });
      return 'sent';
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      const suppressed = [
        'INVITATION_CLOSED',
        'INVITATION_UNAVAILABLE',
        'INVITATION_CONTACT_VERIFICATION_REQUIRED',
      ].includes(code);
      const failureReason =
        suppressed ||
        [
          'SMS_PROVIDER_NOT_CONFIGURED',
          'NOTIFICATION_TRANSPORT_NOT_CONFIGURED',
          'INVITATION_REPLAY_WINDOW_EXPIRED',
        ].includes(code)
          ? code
          : 'INVITATION_DELIVERY_FAILED';
      await this.store.replace('notifications', {
        ...notification,
        status: suppressed ? 'SUPPRESSED' : 'FAILED',
        attempts,
        transportId,
        failureReason,
        lastAttemptAt:
          transportId === 'unconfigured'
            ? undefined
            : (notification.lastAttemptAt ?? clock.toISOString()),
        nextAttemptAt:
          !suppressed &&
          attempts < 5 &&
          code !== 'INVITATION_REPLAY_WINDOW_EXPIRED'
            ? new Date(
                clock.getTime() + Math.min(30 * 2 ** attempts, 600) * 1000,
              ).toISOString()
            : undefined,
      });
      await this.store.audit({
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
        actorId: context.actorId,
        eventType: 'InvitationNotificationDeliveryFailed',
        aggregateType: 'Notification',
        aggregateId: notification.id,
        correlationId: notification.correlationId,
        metadata: { failureReason, attempts },
      });
      return suppressed ? 'suppressed' : 'failed';
    }
  }

  private suppressionFor(identity: NotifiableIdentity): string | undefined {
    if (identity.status !== 'ACTIVE') return 'RECIPIENT_NOT_ACTIVE';
    if (!identity.emailVerifiedAt) return 'RECIPIENT_EMAIL_NOT_VERIFIED';
    return undefined;
  }

  private async identity(id: string): Promise<NotifiableIdentity | undefined> {
    return (await this.store.list<NotifiableIdentity>('identities')).find(
      (entry) => entry.id === id,
    );
  }
}

/** Stable digest of a notification's content, for tests and evidence comparison. */
export function notificationDigest(
  record: Pick<NotificationRecord, 'subject' | 'body'>,
): string {
  return createHash('sha256')
    .update(`${record.subject}\n${record.body}`)
    .digest('hex');
}
