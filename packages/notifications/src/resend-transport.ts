import type { NotificationTransport } from './transport';

export class NotificationDeliveryError extends Error {
  constructor(readonly code: string, readonly retryable: boolean) { super(code); this.name = 'NotificationDeliveryError'; }
}

const escape = (text: string) => text.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

/** Keep independent workers loadable while delivery configuration is unavailable. */
export function createDeferredResendTransport(environment: Record<string, string | undefined>, transport: typeof fetch = fetch): NotificationTransport {
  return { id: 'resend', send: async input => createResendTransport(environment, transport).send(input) };
}

/** The same versioned content is rendered as text and escaped branded HTML. */
export function createResendTransport(
  environment: Record<string, string | undefined>,
  transport: typeof fetch = fetch,
): NotificationTransport {
  const key = environment.RESEND_API_KEY;
  const from = environment.EMAIL_FROM?.trim();
  const replyTo = environment.EMAIL_REPLY_TO?.trim();
  if (!key?.startsWith('re_') || !from) throw new Error('RESEND_CONFIGURATION_REQUIRED');
  let appUrl: URL | undefined;
  if (environment.APP_BASE_URL) {
    try { appUrl = new URL(environment.APP_BASE_URL); } catch { throw new Error('EMAIL_APP_URL_INVALID'); }
    if (appUrl.username || appUrl.password || appUrl.hash || (appUrl.protocol !== 'https:' && !(environment.NODE_ENV !== 'production' && appUrl.protocol === 'http:' && appUrl.hostname === 'localhost'))) throw new Error('EMAIL_APP_URL_INVALID');
  }
  return {
    id: 'resend',
    async send(input) {
      if (!input.idempotencyKey) throw new NotificationDeliveryError('NOTIFICATION_IDEMPOTENCY_KEY_REQUIRED', false);
      let action: URL | undefined;
      if (input.actionUrl) { try { action = new URL(input.actionUrl); } catch { throw new NotificationDeliveryError('RESEND_ACTION_URL_INVALID',false); } if (!appUrl || action.origin!==appUrl.origin || action.pathname!=='/invitations/claim' || !action.hash || action.username || action.password) throw new NotificationDeliveryError('RESEND_ACTION_URL_INVALID',false); }
      const actionUrl = action?.href ?? (appUrl ? appUrl.origin+'/approvals' : undefined);
      const actionLabel = action ? 'Review invitation' : 'Open AssuraPay';
      let response: Response;
      try {
        response = await transport('https://api.resend.com/emails', {
          method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': input.idempotencyKey },
          body: JSON.stringify({ from, to: [input.to], subject: input.subject, text: input.body + (actionUrl ? '\n\n'+actionLabel+': '+actionUrl : ''),
            html: `<main style="font-family:Arial,sans-serif;max-width:640px;margin:auto"><h1 style="color:#007f73">AssuraPay</h1><h2>${escape(input.subject)}</h2><div style="white-space:pre-wrap">${escape(input.body)}</div>${actionUrl ? `<p><a href="${escape(actionUrl)}">${actionLabel}</a></p>` : ''}<hr><p>Open AssuraPay to review and act. This email does not authorize a decision or payment.</p></main>`,
            ...(replyTo ? { reply_to: replyTo } : {}),
          }),
        });
      } catch { throw new NotificationDeliveryError('RESEND_UNAVAILABLE', true); }
      if (!response.ok) throw new NotificationDeliveryError(response.status === 429 ? 'RESEND_RATE_LIMITED' : 'RESEND_DELIVERY_REJECTED', response.status === 429 || response.status >= 500);
      const body = await response.json() as { id?: unknown };
      if (typeof body?.id !== 'string' || !body.id) throw new NotificationDeliveryError('RESEND_RESPONSE_INVALID', true);
      return { providerMessageId: body.id };
    },
  };
}
