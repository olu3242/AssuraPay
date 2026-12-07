import { recordServerConversion } from '../../../../../lib/server-conversion';
import { trust, trustStore, errorResponse } from '../../../../../lib/trust-app';

export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      (origin && origin !== new URL(request.url).origin)
    )
      return Response.json(
        { error: 'AUTHENTICATION_ORIGIN_DENIED' },
        { status: 403 },
      );
    const body = await request.json();
    if (
      !body ||
      typeof body.email !== 'string' ||
      typeof body.password !== 'string' ||
      !body.password
    )
      return Response.json({ error: 'AUTHENTICATION_DENIED' }, { status: 401 });
    const rawSessionToken = crypto.randomUUID();
    const { session } = await trust.identity.login({
      email: body.email,
      password: body.password,
      rawSessionToken,
      ipContext: request.headers.get('x-forwarded-for') ?? undefined,
      userAgentContext: request.headers.get('user-agent') ?? undefined,
      correlationId:
        request.headers.get('x-correlation-id') ?? crypto.randomUUID(),
    });
    const { sessionTokenHash: _hash, ...safeSession } = session;
    const response = Response.json(safeSession, {
      headers: { 'Cache-Control': 'no-store' },
    });
    const maxAge = Math.max(
      0,
      Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000),
    );
    response.headers.append(
      'Set-Cookie',
      'assurapay_session=' +
        rawSessionToken +
        '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=' +
        maxAge,
    );
    if (
      body.analyticsConsent === true &&
      (await trustStore.list<{ userId: string }>('sessions')).filter(
        (row) => row.userId === session.userId,
      ).length === 1
    )
      await recordServerConversion(
        'registration_complete',
        true,
        session.userId,
      );
    return response;
  } catch (error) {
    return errorResponse(error, request.headers.get('x-correlation-id') ?? crypto.randomUUID());
  }
}
