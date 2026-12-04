import type { RequestContext } from '@assurapay/shared';
import type { NotificationEngine } from '@assurapay/notifications';
import { trustStore } from './persistence';
import type { MarketingLead } from './marketing';
export async function queueMarketingNotifications(
  context: RequestContext,
  notifications: NotificationEngine,
) {
  const recipient = process.env.MARKETING_NOTIFICATION_IDENTITY_ID;
  if (!recipient) return;
  for (const lead of (
    await trustStore.list<MarketingLead>('marketingLeads')
  ).filter(
    (row) =>
      row.workspaceId === context.activeWorkspaceId &&
      row.notificationStatus === 'PENDING',
  )) {
    await notifications.raise(context, {
      recipientIdentityId: recipient,
      templateId: 'lead-received',
      variables: { leadReference: lead.id },
      subjectType: 'MarketingLead',
      subjectId: lead.id,
      idempotencyKey: `lead:${lead.id}`,
    });
    await trustStore.replace('marketingLeads', {
      ...lead,
      notificationStatus: 'QUEUED',
    });
  }
}
