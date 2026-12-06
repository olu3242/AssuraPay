/** Stable public wording; diagnostics never contain paths, SQL, keys or caller input. */
export function serviceErrorResponse(error: unknown): Response | undefined {
  const message = error instanceof Error ? error.message : '';
  if (message === 'SESSION_INVALID' || message === 'IDENTITY_INACTIVE')
    return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const infrastructure =
    /^(RUNTIME_|PERSISTENCE_|POSTGRES_|MIGRATION_|SUPABASE_)[A-Z0-9_]+/.exec(
      message,
    )?.[0];
  const stableBusinessCode = /^[A-Z][A-Z0-9_]+$/.test(message);
  if (!infrastructure && stableBusinessCode) return undefined;
  const code =
    infrastructure ??
    (error instanceof Error && error.name === 'PostgresError'
      ? 'DATABASE_OPERATION_FAILED'
      : 'UNCLASSIFIED_SERVICE_FAILURE');
  console.error(
    JSON.stringify({
      component: 'service-boundary',
      event: 'service.unavailable',
      code,
    }),
  );
  return Response.json(
    {
      error: 'SERVICE_UNAVAILABLE',
      message: 'AssuraPay is temporarily unavailable. Please try again later.',
    },
    {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    },
  );
}

export function userFacingServiceError(code?: string): string {
  const messages: Record<string, string> = {
    AUTHENTICATION_DENIED:
      'Sign-in was not completed. Check your email, password and email confirmation.',
    AUTHENTICATION_RATE_LIMITED:
      'Too many attempts. Please wait a moment and try again.',
    AUTHENTICATION_PROVIDER_UNCONFIGURED:
      'Account services are temporarily unavailable. Please try again later.',
    AUTHENTICATION_PROVIDER_UNAVAILABLE:
      'Account services are temporarily unavailable. Please try again later.',
    SERVICE_UNAVAILABLE:
      'AssuraPay is temporarily unavailable. Please try again later.',
    WORKSPACE_ACCESS_DENIED:
      'Choose a workspace your account is authorized to access.',
  };
  if (code && messages[code]) return messages[code];
  if (code && /^(ENFORCEMENT_|PERMISSION_|CATALOGUE_)/.test(code))
    return 'Your account is not authorized to complete this action.';
  return 'The request could not be completed. Please try again or contact support.';
}
