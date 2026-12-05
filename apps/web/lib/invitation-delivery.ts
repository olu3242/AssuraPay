import {
  InvitationTokenCodec,
  resolveInvitationNotification,
  type InvitationNotice,
} from '@assurapay/agreement-creation';
import { trustStore } from './persistence';

export function counterpartyInvitationCodec() {
  const secret = process.env.COUNTERPARTY_INVITATION_SECRET?.trim() ?? '';
  const base = process.env.APP_BASE_URL?.trim() ?? '';
  try {
    return new InvitationTokenCodec(secret, base);
  } catch {
    throw new Error('INVITATION_CONFIGURATION_REQUIRED');
  }
}
export async function resolveCounterpartyInvitationMessage(
  notice: InvitationNotice,
) {
  return resolveInvitationNotification(
    trustStore,
    counterpartyInvitationCodec(),
    notice,
  );
}
