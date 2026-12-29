/** Server-only adapter to the dedicated Neon Auth project's documented Email OTP REST API.
 * Never returns provider session tokens, accepts a client assertion, or follows redirects. */
export class EmailAuthError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function requireAuthJson(request: Request) {
  if (
    !request.headers
      .get('content-type')
      ?.toLowerCase()
      .startsWith('application/json')
  ) {
    throw new EmailAuthError(415, 'A JSON sign-in request is required.');
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new EmailAuthError(403, 'Sign in from the AssuraPay website.');
  }
}

export function canonicalEmail(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  ) {
    throw new EmailAuthError(400, 'Enter a valid email address.');
  }
  return value.trim().toLowerCase();
}

function providerConfig(env: Record<string, string | undefined>) {
  try {
    const base = new URL(env.NEON_AUTH_BASE_URL ?? '');
    const origin = new URL(env.NEON_AUTH_ORIGIN ?? '');
    if (
      base.protocol !== 'https:' ||
      !base.hostname.endsWith('.neon.tech') ||
      !base.pathname.endsWith('/auth') ||
      base.username ||
      base.password ||
      base.search ||
      base.hash ||
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    ) {
      throw new Error('invalid configuration');
    }
    return { base: base.toString().replace(/\/$/, ''), origin: origin.origin };
  } catch {
    throw new EmailAuthError(
      503,
      'Secure email verification is temporarily unavailable.',
    );
  }
}

async function post(
  endpoint: '/email-otp/send-verification-otp' | '/sign-in/email-otp',
  payload: Record<string, string>,
  env: Record<string, string | undefined>,
  fetcher: typeof fetch,
) {
  const { base, origin } = providerConfig(env);
  let response: Response;
  try {
    response = await fetcher(base + endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify(payload),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new EmailAuthError(
      503,
      'Secure email verification is temporarily unavailable.',
    );
  }
  if (response.status === 429)
    throw new EmailAuthError(
      429,
      'Please wait before requesting or entering another code.',
    );
  if (!response.ok) {
    if (
      endpoint === '/sign-in/email-otp' &&
      [400, 401, 403].includes(response.status)
    ) {
      throw new EmailAuthError(
        401,
        'The code is invalid or expired. Request a new code and try again.',
      );
    }
    throw new EmailAuthError(
      503,
      'Secure email verification is temporarily unavailable.',
    );
  }
  try {
    return (await response.json()) as {
      success?: boolean;
      token?: string;
      user?: {
        id?: string;
        email?: string;
        emailVerified?: boolean;
        name?: string;
      };
    };
  } catch {
    throw new EmailAuthError(
      503,
      'Secure email verification is temporarily unavailable.',
    );
  }
}

export async function sendManagedEmailOtp(
  email: unknown,
  env: Record<string, string | undefined> = process.env,
  fetcher = fetch,
) {
  const normalized = canonicalEmail(email);
  const result = await post(
    '/email-otp/send-verification-otp',
    { email: normalized, type: 'sign-in' },
    env,
    fetcher,
  );
  if (result.success !== true)
    throw new EmailAuthError(
      503,
      'Secure email verification is temporarily unavailable.',
    );
  return Response.json(
    {
      verificationRequired: true,
      message: 'Check your email for a one-time code.',
    },
    { status: 202, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function verifyManagedEmailOtp(
  email: unknown,
  otp: unknown,
  name: unknown,
  env: Record<string, string | undefined> = process.env,
  fetcher = fetch,
) {
  const normalized = canonicalEmail(email);
  if (typeof otp !== 'string' || !/^\d{6}$/.test(otp))
    throw new EmailAuthError(400, 'Enter the six-digit code from your email.');
  const displayName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
  const result = await post(
    '/sign-in/email-otp',
    { email: normalized, otp, ...(displayName ? { name: displayName } : {}) },
    env,
    fetcher,
  );
  const user = result.user;
  if (
    !result.token ||
    !user ||
    typeof user.id !== 'string' ||
    !user.id ||
    user.emailVerified !== true ||
    typeof user.email !== 'string' ||
    user.email.trim().toLowerCase() !== normalized
  ) {
    throw new EmailAuthError(401, 'Email ownership could not be verified.');
  }
  // Stable branch-qualified provider subject prevents cross-provider or cross-project account linking.
  return {
    email: normalized,
    displayName: (user.name || displayName || 'AssuraPay user').slice(0, 120),
    providerSubjectReference: providerConfig(env).base + '#' + user.id,
  };
}

export function emailAuthFailure(error: unknown) {
  const status = error instanceof EmailAuthError ? error.status : 503;
  const message =
    error instanceof EmailAuthError
      ? error.message
      : 'Secure sign-in is temporarily unavailable. Please try again.';
  return Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}
