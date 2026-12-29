import { describe, expect, it, vi } from 'vitest';
import { createDeferredResendTransport } from './resend-transport';
describe('deferred Resend configuration', () => {
  it('keeps worker composition loadable but cannot acknowledge an unconfigured delivery', async () => {
    const network = vi.fn();
    const transport = createDeferredResendTransport({}, network);
    expect(transport.id).toBe('resend');
    await expect(transport.send({ to: 'recipient@example.test', subject: 'Invitation', body: 'Review the agreement', idempotencyKey: 'notice-1' })).rejects.toThrow('RESEND_CONFIGURATION_REQUIRED');
    expect(network).not.toHaveBeenCalled();
  });
  it('uses the canonical adapter and unchanged provider idempotency when configuration is supplied', async () => {
    const environment: Record<string,string> = {};
    const network = vi.fn().mockResolvedValue(Response.json({ id: 'unit-delivery' }));
    const transport = createDeferredResendTransport(environment, network);
    environment.RESEND_API_KEY = 're_unit_test'; environment.EMAIL_FROM = 'notice@example.test';
    expect(await transport.send({ to: 'recipient@example.test', subject: 'Invitation', body: 'Review the agreement', idempotencyKey: 'notice-1' })).toEqual({ providerMessageId: 'unit-delivery' });
    expect(network.mock.calls[0][0]).toBe('https://api.resend.com/emails');
    expect(network.mock.calls[0][1].headers['Idempotency-Key']).toBe('notice-1');
  });
});
