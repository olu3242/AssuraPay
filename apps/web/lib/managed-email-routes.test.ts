import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { loginVerifiedProvider, syntheticLogin, register, verifyEmail } =
  vi.hoisted(() => ({
    loginVerifiedProvider: vi.fn(),
    syntheticLogin: vi.fn(),
    register: vi.fn(),
    verifyEmail: vi.fn(),
  }));
vi.mock('./trust-app', () => ({
  trust: {
    identity: {
      loginVerifiedProvider,
      login: syntheticLogin,
      register,
      verifyEmail,
    },
  },
  errorResponse: () => Response.json({ error: 'denied' }, { status: 403 }),
}));

import { POST as registerRoute } from '../app/api/v1/auth/register/route';
import { POST as loginRoute } from '../app/api/v1/auth/login/route';
import { POST as verifyRoute } from '../app/api/v1/auth/verify-email/route';

const request = (body: unknown) =>
  new Request('https://preview.example.com/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const proof = {
  token: 'private-provider-session',
  user: {
    id: 'verified-subject',
    email: 'buyer@example.com',
    name: 'Buyer',
    emailVerified: true,
  },
};

describe('hosted auth routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL', 'NEON_AUTH');
    vi.stubEnv(
      'NEON_AUTH_BASE_URL',
      'https://example.neonauth.neon.tech/staging/auth',
    );
    vi.stubEnv('NEON_AUTH_ORIGIN', 'https://preview.example.com');
    vi.stubEnv('VERCEL', '1');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it('both registration and returning sign-in request email delivery, never a local session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true })),
    );
    for (const handler of [registerRoute, loginRoute]) {
      const response = await handler(
        request({ email: 'buyer@example.com', displayName: 'Buyer' }),
      );
      expect(response.status).toBe(202);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(await response.json()).toMatchObject({
        verificationRequired: true,
      });
    }
    expect(register).not.toHaveBeenCalled();
    expect(syntheticLogin).not.toHaveBeenCalled();
    expect(loginVerifiedProvider).not.toHaveBeenCalled();
  });
  it('accepts only confirmed provider proof, and never returns the provider token or stored hash', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(proof)),
    );
    loginVerifiedProvider.mockResolvedValue({
      session: {
        id: 'local-session',
        userId: 'buyer-id',
        sessionTokenHash: 'private-local-hash',
      },
    });
    const response = await loginRoute(
      request({
        email: 'buyer@example.com',
        otp: '123456',
        providerSubjectReference: 'attacker-controlled',
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toMatch(
      /HttpOnly; Secure; SameSite=Lax/,
    );
    expect(await response.json()).toEqual({
      id: 'local-session',
      userId: 'buyer-id',
    });
    expect(loginVerifiedProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        providerSubjectReference: expect.stringMatching(/#verified-subject$/),
        email: 'buyer@example.com',
      }),
    );
    expect(syntheticLogin).not.toHaveBeenCalled();
  });
  it('denies wrong, expired, unverified or replayed code without issuing a cookie', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ message: 'INVALID_OTP' }, { status: 400 }),
      ),
    );
    const response = await loginRoute(
      request({ email: 'buyer@example.com', otp: '123456' }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(loginVerifiedProvider).not.toHaveBeenCalled();
    expect(
      (await verifyRoute(request({ userId: 'id', token: 'raw-token' }))).status,
    ).toBe(403);
    expect(verifyEmail).not.toHaveBeenCalled();
  });
  it('refuses hosted DIRECT_RETURN even when explicitly set', async () => {
    vi.stubEnv('ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL', 'DIRECT_RETURN');
    expect(
      (await loginRoute(request({ email: 'buyer@example.com' }))).status,
    ).toBe(503);
    expect(
      (await registerRoute(request({ email: 'buyer@example.com' }))).status,
    ).toBe(503);
    expect(syntheticLogin).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });
});
