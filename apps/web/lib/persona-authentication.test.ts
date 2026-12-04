import { describe, expect, it, vi } from 'vitest';
import { authenticatePersonaTester } from '../../../scripts/persona-authentication.mjs';

describe('credential-backed persona provisioning', () => {
  it('requires credentials and never falls back to email-only login', async () => {
    const call = vi.fn();
    await expect(authenticatePersonaTester({ call, email: 'test@example.test' })).rejects.toThrow('TESTER_PASSWORD_REQUIRED');
    expect(call).not.toHaveBeenCalled();
  });
  it('passes credentials only to the canonical login endpoint', async () => {
    const call = vi.fn().mockResolvedValue({ ok: true });
    await authenticatePersonaTester({ call, email: 'test@example.test', password: 'credential-test-password' });
    expect(call).toHaveBeenCalledWith('POST', '/api/v1/auth/login', { email: 'test@example.test', password: 'credential-test-password' });
  });
  it('requires actual email confirmation after signup', async () => {
    const call = vi.fn().mockResolvedValue({ ok: true });
    await expect(authenticatePersonaTester({ call, email: 'test@example.test', password: 'credential-test-password', register: true })).rejects.toThrow('TESTER_CONFIRMATION_REQUIRED');
    expect(call).toHaveBeenCalledTimes(1);
  });
});
