import { describe, expect, it, vi } from 'vitest';
import {
  sendManagedEmailOtp,
  verifyManagedEmailOtp,
} from './managed-email-auth';
import {
  loadIdentityVerificationConfig,
  IdentityService,
} from '@assurapay/identity';
import { InMemoryTrustStore } from '@assurapay/database';

const env = {
  NEON_AUTH_BASE_URL: 'https://example.neonauth.neon.tech/staging/auth',
  NEON_AUTH_ORIGIN: 'https://staging.example.com',
};
const proof = {
  token: 'never-returned',
  user: {
    id: 'provider-1',
    email: 'buyer@example.com',
    emailVerified: true,
    name: 'Buyer',
  },
};
const reply = (body: unknown, status = 200) =>
  vi.fn(async () => Response.json(body, { status })) as unknown as typeof fetch;

describe('managed email authentication boundary', () => {
  it('returns only the pending state, never a code or provider token', async () => {
    const send = reply({ success: true, token: 'secret', otp: '123456' });
    const response = await sendManagedEmailOtp(
      ' Buyer@Example.com ',
      env,
      send,
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({
      verificationRequired: true,
      message: 'Check your email for a one-time code.',
    });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(send).toHaveBeenCalledWith(
      expect.stringContaining('/email-otp/send-verification-otp'),
      expect.objectContaining({
        redirect: 'error',
        body: JSON.stringify({ email: 'buyer@example.com', type: 'sign-in' }),
      }),
    );
  });
  it('requires a verified, matching, stable provider subject and strips the provider session', async () => {
    expect(
      await verifyManagedEmailOtp(
        'buyer@example.com',
        '123456',
        'Buyer',
        env,
        reply(proof),
      ),
    ).toEqual({
      email: 'buyer@example.com',
      displayName: 'Buyer',
      providerSubjectReference: env.NEON_AUTH_BASE_URL + '#provider-1',
    });
    await expect(
      verifyManagedEmailOtp(
        'seller@example.com',
        '123456',
        '',
        env,
        reply(proof),
      ),
    ).rejects.toThrow('Email ownership');
    await expect(
      verifyManagedEmailOtp(
        'buyer@example.com',
        '123456',
        '',
        env,
        reply({ ...proof, user: { ...proof.user, emailVerified: false } }),
      ),
    ).rejects.toThrow('Email ownership');
    await expect(
      verifyManagedEmailOtp(
        'buyer@example.com',
        '123456',
        '',
        env,
        reply({ message: 'INVALID_OTP' }, 400),
      ),
    ).rejects.toThrow('invalid or expired');
    await expect(
      verifyManagedEmailOtp(
        'buyer@example.com',
        '123456',
        '',
        env,
        reply({ message: 'RATE_LIMIT' }, 429),
      ),
    ).rejects.toThrow('Please wait');
    await expect(
      verifyManagedEmailOtp(
        'buyer@example.com',
        'wrong',
        '',
        env,
        reply(proof),
      ),
    ).rejects.toThrow('six-digit');
  });
  it('denies direct-return on hosted deployments and invalid provider configuration', async () => {
    expect(() =>
      loadIdentityVerificationConfig({
        ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL: 'DIRECT_RETURN',
        VERCEL: '1',
      }),
    ).toThrow('restricted');
    expect(() =>
      loadIdentityVerificationConfig({
        ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL: 'DIRECT_RETURN',
        ASSURAPAY_DEPLOYMENT: 'staging',
      }),
    ).toThrow('restricted');
    expect(
      loadIdentityVerificationConfig({
        ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL: 'NEON_AUTH',
        VERCEL: '1',
      }).channel,
    ).toBe('NEON_AUTH');
    await expect(
      sendManagedEmailOtp(
        'buyer@example.com',
        { ...env, NEON_AUTH_BASE_URL: 'https://evil.example.com/auth' },
        reply({ success: true }),
      ),
    ).rejects.toThrow('unavailable');
  });
  it('creates only verified subjects, preserves returning identity and rejects email substitution', async () => {
    const store = new InMemoryTrustStore();
    const identity = new IdentityService(store);
    const input = {
      email: 'buyer@example.com',
      displayName: 'Buyer',
      providerSubjectReference: 'branch#buyer',
      rawSessionToken: 'test-session-1',
      correlationId: 'test',
    };
    const first = await identity.loginVerifiedProvider(input);
    const second = await identity.loginVerifiedProvider({
      ...input,
      rawSessionToken: 'test-session-2',
    });
    expect(first.session.userId).toEqual(second.session.userId);
    expect(first.session.status).toBe('ACTIVE');
    await expect(
      identity.loginVerifiedProvider({
        ...input,
        providerSubjectReference: 'branch#other',
      }),
    ).rejects.toThrow('AUTHENTICATION_DENIED');
    await expect(
      identity.loginVerifiedProvider({ ...input, email: 'seller@example.com' }),
    ).rejects.toThrow('AUTHENTICATION_DENIED');
    const seller = await identity.loginVerifiedProvider({
      ...input,
      email: 'seller@example.com',
      displayName: 'Seller',
      providerSubjectReference: 'branch#seller',
      rawSessionToken: 'test-session-3',
    });
    expect(seller.session.userId).not.toEqual(first.session.userId);
  });
});
