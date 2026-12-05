/** Provider selection is deployment configuration. Accepting a request is never proof of delivery. */
export interface SmsTransport {
  id: string;
  send(input: {
    to: string;
    body: string;
    idempotencyKey: string;
  }): Promise<{ providerMessageId: string }>;
}
export const unconfiguredSmsTransport: SmsTransport = {
  id: 'unconfigured',
  async send() {
    throw new Error('SMS_PROVIDER_NOT_CONFIGURED');
  },
};
export type InvitationNotificationScope = {
  tenantId: string;
  workspaceId: string;
  actorId: string;
  correlationId: string;
};
export type InvitationNotification = {
  invitationId: string;
  generation: number;
  channel: 'EMAIL' | 'SMS';
  recipientMasked: string;
  recipientFingerprint?: string;
  challengeId?: string;
  reminder?: number;
};
export type InvitationNotificationOptions = {
  sms?: SmsTransport;
  resolve: (
    notice: InvitationNotification,
  ) => Promise<{
    to: string;
    subject: string;
    body: string;
    actionUrl?: string;
  }>;
};
