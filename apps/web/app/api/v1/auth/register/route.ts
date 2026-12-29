import { supabaseAuthentication, errorResponse } from '../../../../../lib/trust-app';

/** Supabase delivers confirmation; local identity is provisioned after verified sign-in. */
export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(request.url).origin))
      return Response.json({ error: 'AUTHENTICATION_ORIGIN_DENIED' }, { status: 403 });
    const body = await request.json();
    if (!body || typeof body.email !== 'string' || !body.email.includes('@') || typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 4096 || typeof body.displayName !== 'string' || !body.displayName.trim())
      return Response.json({ error: 'REGISTRATION_INPUT_INVALID' }, { status: 400 });
    await supabaseAuthentication.signUp({ email: body.email, password: body.password, displayName: body.displayName.trim() });
    return Response.json({ verificationRequired: true, message: 'Check your email to confirm your address, then sign in.' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return errorResponse(error, request.headers.get('x-correlation-id') ?? crypto.randomUUID()); }
}
