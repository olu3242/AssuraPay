/** Engine 01 verification channels. Real deployments use managed email OTP;
 * direct-return remains an isolated local synthetic test contract only. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export type IdentityVerificationChannel = 'DIRECT_RETURN' | 'NOTIFICATION_ENGINE' | 'NEON_AUTH';

export type IdentityVerificationConfig = {
  channel: IdentityVerificationChannel;
  /** How long a freshly minted verification token stays usable. */
  tokenTtlMs: number;
};

export class IdentityVerificationConfigError extends Error {
  constructor(
    readonly code: 'VERIFICATION_CHANNEL_UNSET' | 'VERIFICATION_CHANNEL_UNKNOWN' | 'VERIFICATION_CHANNEL_UNAVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'IdentityVerificationConfigError';
  }
}

/** Twenty-four hours, matching the horizon a person plausibly acts on a registration within. */
const DEFAULT_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Reads the verification channel from the environment. No default, deliberately.
 *
 * An unset value is refused rather than assumed, because both possible assumptions are bad: taking
 * `DIRECT_RETURN` silently would make an unconfigured production deployment return verification
 * tokens over its API, and taking `NOTIFICATION_ENGINE` silently would make registration fail at
 * runtime on a deployment that had no way to know it needed something that does not exist yet.
 */
export function loadIdentityVerificationConfig(
  env: Record<string, string | undefined>,
): IdentityVerificationConfig {
  const channel = env.ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL?.trim();

  if (!channel)
    throw new IdentityVerificationConfigError(
      'VERIFICATION_CHANNEL_UNSET',
      'set ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL=NEON_AUTH for a hosted deployment; DIRECT_RETURN is local synthetic testing only.',
    );

  if (channel === 'NOTIFICATION_ENGINE')
    throw new IdentityVerificationConfigError(
      'VERIFICATION_CHANNEL_UNAVAILABLE',
      'ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL=NOTIFICATION_ENGINE requires Engine 09 ' +
        '(Notification & Communication), which docs/ENGINE_CATALOG.md marks Deferred. This value is ' +
        'accepted by the type and refused at load so that the deployment which eventually needs it ' +
        'fails loudly here rather than silently sending nothing.',
    );

  if (channel === 'DIRECT_RETURN' && (env.VERCEL === '1' || env.VERCEL_ENV || ['staging', 'production'].includes((env.ASSURAPAY_DEPLOYMENT ?? '').trim().toLowerCase())))
    throw new IdentityVerificationConfigError('VERIFICATION_CHANNEL_UNAVAILABLE', 'DIRECT_RETURN is restricted to isolated local synthetic environments.');

  if (channel === 'DIRECT_RETURN' && env.NODE_ENV === 'production') {
    let localDatabase = false;
    try {
      localDatabase = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.ASSURAPAY_DATABASE_URL ?? '').hostname);
    } catch { /* no local database configured */ }
    if (!localDatabase) throw new IdentityVerificationConfigError('VERIFICATION_CHANNEL_UNAVAILABLE', 'DIRECT_RETURN requires a loopback database in production-mode test builds.');
  }

  if (channel !== 'DIRECT_RETURN' && channel !== 'NEON_AUTH')
    throw new IdentityVerificationConfigError(
      'VERIFICATION_CHANNEL_UNKNOWN',
      `ASSURAPAY_IDENTITY_VERIFICATION_CHANNEL=${channel} is not a channel. Use NEON_AUTH for hosted deployments or DIRECT_RETURN for isolated local tests.`,
    );

  const ttl = env.ASSURAPAY_IDENTITY_VERIFICATION_TTL_MS
    ? Number(env.ASSURAPAY_IDENTITY_VERIFICATION_TTL_MS)
    : DEFAULT_TOKEN_TTL_MS;

  return { channel, tokenTtlMs: Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_TOKEN_TTL_MS };
}

/** A verification token: 32 random bytes, hex-encoded. */
export function mintVerificationToken(): string {
  return randomBytes(32).toString('hex');
}

export function verificationTokenDigest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Constant-time comparison of a presented token against a stored digest.
 *
 * `timingSafeEqual` throws on length mismatch, so the digests are compared rather than the raw
 * values — a digest is always 64 hex characters, which makes the lengths equal by construction and
 * keeps the comparison from leaking through an exception rather than through timing.
 */
export function verificationTokenMatches(presented: string, storedDigest: string): boolean {
  const candidate = Buffer.from(verificationTokenDigest(presented), 'hex');
  const stored = Buffer.from(storedDigest, 'hex');
  if (candidate.length !== stored.length) return false;
  return timingSafeEqual(candidate, stored);
}
