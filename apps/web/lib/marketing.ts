import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { TrustPersistence } from '@assurapay/shared';
import { configurationId } from './product-configuration';

export const CONVERSION_EVENTS = [
  'page_view',
  'cta_click',
  'registration_start',
  'registration_complete',
  'demo_request',
  'onboarding_complete',
  'first_agreement',
] as const;
const leadShape = z
  .object({
    email: z.string().email().max(254),
    name: z.string().trim().min(2).max(100),
    organization: z.string().trim().min(2).max(160),
    intent: z.enum(['pilot', 'demo', 'briefing', 'contact']),
    segment: z.enum([
      'buyer',
      'seller',
      'enterprise',
      'institution',
      'finance',
    ]),
    message: z.string().max(2000).default(''),
    consent: z.literal(true),
    website: z.string().max(200).default(''),
    analyticsConsent: z.boolean().optional(),
    token: z.string().max(500),
  })
  .strict();
export type MarketingLead = {
  id: string;
  tenantId: string;
  workspaceId: string;
  name: string;
  email: string;
  organization: string;
  intent: string;
  segment: string;
  message: string;
  consentAt: string;
  createdAt: string;
  notificationStatus: 'PENDING' | 'QUEUED';
};
export class MarketingService {
  constructor(
    private readonly store: TrustPersistence,
    private readonly binding: {
      tenantId: string;
      workspaceId: string;
      secret: string;
    },
    private readonly clock = () => Date.now(),
  ) {
    if (!binding.tenantId || !binding.workspaceId || binding.secret.length < 32)
      throw new Error('MARKETING_CONFIGURATION_REQUIRED');
  }
  token() {
    const value = `${this.clock()}.${randomUUID()}`;
    return `${value}.${createHmac('sha256', this.binding.secret).update(value).digest('hex')}`;
  }
  async lead(raw: unknown) {
    const input = leadShape.parse(raw);
    if (input.website) throw new Error('MARKETING_SUBMISSION_DENIED');
    const [stamp, nonce, signature] = input.token.split('.'),
      value = `${stamp}.${nonce}`;
    const expected = createHmac('sha256', this.binding.secret)
      .update(value)
      .digest();
    if (
      !/^[a-f0-9]{64}$/.test(signature ?? '') ||
      !timingSafeEqual(expected, Buffer.from(signature, 'hex')) ||
      !Number.isFinite(Number(stamp)) ||
      this.clock() - Number(stamp) < 1500 ||
      this.clock() - Number(stamp) > 30 * 60_000
    )
      throw new Error('MARKETING_SUBMISSION_DENIED');
    const email = input.email.toLowerCase();
    // One lead per email/day and one use per issued form token. Unique durable rows arbitrate concurrent posts.
    const fingerprint = createHmac('sha256', this.binding.secret)
      .update(email)
      .digest('hex');
    const id = configurationId(
      `${this.binding.workspaceId}:${fingerprint}:${Math.floor(this.clock() / 86_400_000)}`,
    );
    const existing = (
      await this.store.list<MarketingLead>('marketingLeads')
    ).find(
      (row) => row.id === id && row.workspaceId === this.binding.workspaceId,
    );
    if (existing) return { accepted: true };
    const createdAt = new Date(this.clock()).toISOString();
    const lead: MarketingLead = {
      id,
      tenantId: this.binding.tenantId,
      workspaceId: this.binding.workspaceId,
      email,
      name: input.name,
      organization: input.organization,
      intent: input.intent,
      segment: input.segment,
      message: input.message,
      createdAt,
      consentAt: createdAt,
      notificationStatus: 'PENDING',
    };
    await this.store.transaction(async (tx) => {
      await tx.append('marketingFormUses', {
        id: configurationId(nonce),
        tenantId: this.binding.tenantId,
        workspaceId: this.binding.workspaceId,
        usedAt: createdAt,
      });
      await tx.append('marketingLeads', lead);
      if (input.analyticsConsent && input.intent === 'demo')
        await tx.append('conversionEvents', {
          id: configurationId('demo:' + id),
          tenantId: this.binding.tenantId,
          workspaceId: this.binding.workspaceId,
          event: 'demo_request',
          path: '/contact',
          createdAt,
        });
      await tx.audit({
        actorId: 'public-acquisition',
        tenantId: this.binding.tenantId,
        workspaceId: this.binding.workspaceId,
        eventType: 'MarketingLeadReceived',
        aggregateType: 'MarketingLead',
        aggregateId: id,
        correlationId: id,
        metadata: { intent: input.intent, segment: input.segment },
      });
      await tx.emit({
        tenantId: this.binding.tenantId,
        workspaceId: this.binding.workspaceId,
        eventType: 'MarketingLeadReceived',
        aggregateType: 'MarketingLead',
        aggregateId: id,
        eventVersion: 1,
        correlationId: id,
        payload: { leadId: id },
      });
    });
    return { accepted: true };
  }
  async conversion(raw: unknown) {
    const data = z
      .object({
        event: z.enum([
          'page_view',
          'cta_click',
          'registration_start',
          'registration_complete',
          'demo_request',
          'onboarding_complete',
          'first_agreement',
        ]),
        path: z.enum(['/', '/contact', '/start']),
        segment: z
          .enum(['buyer', 'seller', 'enterprise', 'institution', 'finance'])
          .optional(),
        consent: z.literal(true),
        token: z.string().max(500),
      })
      .strict()
      .parse(raw);
    if (
      ![
        'page_view',
        'cta_click',
        'registration_start',
        'demo_request',
      ].includes(data.event)
    )
      throw new Error('CONVERSION_SERVER_EVENT_REQUIRED');
    // Consent-only events retain no IP, cookie identifier, contact fields, agreement contents or financial data.
    const [stamp, nonce, signature] = data.token.split('.');
    const expected = createHmac('sha256', this.binding.secret)
      .update(`${stamp}.${nonce}`)
      .digest();
    if (
      !/^[a-f0-9]{64}$/.test(signature ?? '') ||
      !timingSafeEqual(expected, Buffer.from(signature, 'hex')) ||
      !Number.isFinite(Number(stamp)) ||
      Math.abs(this.clock() - Number(stamp)) > 30 * 60_000
    )
      throw new Error('MARKETING_SUBMISSION_DENIED');
    const id = configurationId(`${nonce}:${data.event}:${data.path}`);
    if (
      (await this.store.list<{ id: string }>('conversionEvents')).some(
        (row) => row.id === id,
      )
    )
      return { accepted: true };
    await this.store.append('conversionEvents', {
      id,
      tenantId: this.binding.tenantId,
      workspaceId: this.binding.workspaceId,
      event: data.event,
      path: data.path,
      segment: data.segment,
      createdAt: new Date(this.clock()).toISOString(),
    });
    return { accepted: true };
  }
}
