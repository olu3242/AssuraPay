import { loadIdentityVerificationConfig } from '@assurapay/identity';
import { trust, errorResponse } from '../../../../../lib/trust-app';
import {
  EmailAuthError,
  emailAuthFailure,
  sendManagedEmailOtp,
  verifyManagedEmailOtp,
  requireAuthJson,
} from '../../../../../lib/managed-email-auth';

export async function POST(request: Request) {
  let synthetic = false;
  try {
    const config = loadIdentityVerificationConfig(process.env);
    synthetic = config.channel === 'DIRECT_RETURN';
    if (!synthetic) requireAuthJson(request);
    const body = await request.json();
    const rawSessionToken = crypto.randomUUID();
    const correlationId =
      request.headers.get('x-correlation-id') ?? crypto.randomUUID();
    let result;
    if (config.channel === 'NEON_AUTH') {
      if (body.otp === undefined) return await sendManagedEmailOtp(body.email);
      const proof = await verifyManagedEmailOtp(
        body.email,
        body.otp,
        body.displayName,
      );
      try {
        result = await trust.identity.loginVerifiedProvider({
          ...proof,
          rawSessionToken,
          correlationId,
        });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === 'AUTHENTICATION_DENIED'
        ) {
          throw new EmailAuthError(
            401,
            'This account cannot be signed in. Contact support.',
          );
        }
        throw error;
      }
    } else {
      result = await trust.identity.login({
        email: body.email,
        rawSessionToken,
        correlationId,
      });
    }
    const { sessionTokenHash: _hash, ...safeSession } = result.session;
    const response = Response.json(safeSession, {
      headers: { 'Cache-Control': 'no-store' },
    });
    response.headers.append(
      'Set-Cookie',
      `assurapay_session=${rawSessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800`,
    );
    return response;
  } catch (error) {
    return synthetic ? errorResponse(error) : emailAuthFailure(error);
  }
}
