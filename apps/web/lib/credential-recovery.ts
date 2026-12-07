import { errorResponse, supabaseAuthentication, trust } from './trust-app';

export async function credentialRecovery(request: Request, mode: 'request' | 'reset') {
  const origin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(request.url).origin))
    return Response.json({ error: 'AUTHENTICATION_ORIGIN_DENIED' }, { status: 403 });
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 32768) return Response.json({ error: 'AUTHENTICATION_INPUT_INVALID' }, { status: 400 });
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw); } catch { return Response.json({ error: 'AUTHENTICATION_INPUT_INVALID' }, { status: 400 }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'AUTHENTICATION_INPUT_INVALID' }, { status: 400 });
    if (mode === 'request') {
      if (typeof body.email !== 'string' || !body.email.includes('@') || body.email.length > 254)
        return Response.json({ error: 'AUTHENTICATION_INPUT_INVALID' }, { status: 400 });
      await supabaseAuthentication.requestPasswordRecovery(body.email);
      return Response.json({ message: 'If that address can recover an account, check its inbox for a recovery link.' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
    }
    if (typeof body.tokenHash !== 'string' || !/^[A-Za-z0-9_-]{32,256}$/.test(body.tokenHash) || typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 4096)
      return Response.json({ error: 'AUTHENTICATION_INPUT_INVALID' }, { status: 400 });
    const correlationId = crypto.randomUUID();
    const proof = await supabaseAuthentication.exchangeRecoveryProof(body.tokenHash);
    const recovery = await trust.identity.beginCredentialRecovery({ accessToken: proof.accessToken, correlationId });
    await supabaseAuthentication.updatePassword({ accessToken: proof.accessToken, password: body.password });
    await trust.identity.completeCredentialRecovery({ ...recovery, correlationId });
    return Response.json({ passwordChanged: true, signInRequired: true }, { headers: { 'Cache-Control': 'no-store', 'Set-Cookie': 'assurapay_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0' } });
  } catch (error) { return errorResponse(error, request.headers.get('x-correlation-id') ?? crypto.randomUUID()); }
}
