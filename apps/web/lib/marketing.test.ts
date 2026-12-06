import { describe, it, expect } from 'vitest';
import { InMemoryTrustStore } from '@assurapay/database';
import { MarketingService } from './marketing';
describe('consented durable acquisition', () => {
  it('rejects tampering, instant bots and unconsented leads; stores no contact data in audit', async () => {
    const store = new InMemoryTrustStore();
    let time = Date.now();
    const service = new MarketingService(
      store,
      {
        tenantId: 'tenant',
        workspaceId: 'marketing',
        secret: 'test-only-marketing-secret-of-at-least-32-chars',
      },
      () => time,
    );
    const input = {
      name: 'Pilot Buyer',
      organization: 'Example Company',
      email: 'buyer@example.test',
      intent: 'pilot',
      segment: 'buyer',
      message: 'Equipment procurement',
      consent: true,
      website: '',
      token: service.token(),
    };
    await expect(service.lead(input)).rejects.toThrow(
      'MARKETING_SUBMISSION_DENIED',
    );
    time += 2000;
    await expect(service.lead({ ...input, consent: false })).rejects.toThrow();
    await expect(
      service.lead({ ...input, token: input.token + 'tamper' }),
    ).rejects.toThrow();
    expect(await service.lead(input)).toEqual({ accepted: true });
    await service.lead(input);
    expect(await store.list('marketingLeads')).toHaveLength(1);
    expect(JSON.stringify(await store.list('auditRecords'))).not.toContain(
      input.email,
    );
    await service.conversion({
      event: 'cta_click',
      path: '/',
      consent: true,
      token: service.token(),
    });
    expect(JSON.stringify(await store.list('conversionEvents'))).not.toContain(
      input.email,
    );
  });
});
