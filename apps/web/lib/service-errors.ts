import { operationalCorrelation } from './operational-telemetry';

const AUTHENTICATION_DIAGNOSTIC_CODES = new Set([
  'AUTH_CONFIG_URL_REQUIRED', 'AUTH_CONFIG_URL_INVALID', 'AUTH_CONFIG_KEY_REQUIRED', 'AUTH_CONFIG_KEY_INVALID',
  'SUPABASE_PROJECT_MISMATCH', 'SUPABASE_PROJECT_URL_REQUIRED', 'SUPABASE_PROJECT_URL_INVALID',
  'SUPABASE_PROJECT_ALIAS_MISMATCH', 'SUPABASE_PUBLIC_KEY_ALIAS_MISMATCH', 'SUPABASE_DATABASE_URL_INVALID',
  'SUPABASE_DATABASE_PROJECT_UNVERIFIED', 'SUPABASE_DATABASE_PROJECT_MISMATCH',
]);

/** Configuration failures expose a support reference, never a provider response or configured value. */
export function authenticationErrorResponse(error: unknown, requestCorrelation?: string): Response | undefined {
  const code = error instanceof Error ? error.message : '';
  const status = code === 'AUTHENTICATION_PROVIDER_UNCONFIGURED' || code === 'AUTHENTICATION_PROVIDER_UNAVAILABLE'
    ? 503 : code === 'AUTHENTICATION_RATE_LIMITED' ? 429 : code === 'AUTHENTICATION_DENIED' ? 401 : undefined;
  if (!status) return undefined;
  const correlationId = operationalCorrelation(requestCorrelation);
  if (status === 503) {
    const diagnostic = (error as Error & { diagnosticCode?: unknown }).diagnosticCode;
    const diagnosticCode = typeof diagnostic === 'string' && AUTHENTICATION_DIAGNOSTIC_CODES.has(diagnostic) ? diagnostic : undefined;
    console.error(JSON.stringify({ component: 'authentication-boundary', event: 'authentication.unavailable', code, correlationId, ...(diagnosticCode ? { diagnosticCode } : {}) }));
  }
  return Response.json({ error: code, message: userFacingServiceError(code), correlationId }, {
    status,
    headers: { 'Cache-Control': 'no-store', 'x-correlation-id': correlationId, ...((status === 503 || status === 429) ? { 'Retry-After': '60' } : {}) },
  });
}

/** Stable public wording; diagnostics never contain paths, SQL, keys or caller input. */
export function serviceErrorResponse(error: unknown, requestCorrelation?: string): Response | undefined {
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
  const correlationId = requestCorrelation === undefined ? undefined : operationalCorrelation(requestCorrelation);
  console.error(
    JSON.stringify({
      component: 'service-boundary',
      event: 'service.unavailable',
      code,
      ...(correlationId ? { correlationId } : {}),
    }),
  );
  return Response.json(
    {
      error: 'SERVICE_UNAVAILABLE',
      message: 'AssuraPay is temporarily unavailable. Please try again later.',
      ...(correlationId ? { correlationId } : {}),
    },
    {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '60', ...(correlationId ? { 'x-correlation-id': correlationId } : {}) },
    },
  );
}

export function userFacingServiceFailure(body: { error?: string; message?: string; correlationId?: string } | null): string {
  const message = body?.message ?? userFacingServiceError(body?.error);
  return body?.correlationId && /^[A-Za-z0-9_-]{1,80}$/.test(body.correlationId)
    ? `${message} Reference: ${body.correlationId}.`
    : message;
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
    EVIDENCE_FILE_INVALID:
      'Provide a document reference, media type and a 64-character SHA-256 fingerprint.',
    EVIDENCE_SELF_REVIEW_DENIED:
      'An independent reviewer must review the submission. The submitter or work assignee cannot approve it.',
    EVIDENCE_DELIVERABLE_MISMATCH:
      'The selected evidence does not match the work item and deliverable.',
    EVIDENCE_MILESTONE_MISMATCH:
      'The deliverable is not part of the scheduled execution milestone.',
    EVIDENCE_WORK_NOT_READY:
      'The work and execution must be active or submitted before evidence can be accepted.',
    MANDATORY_EVIDENCE_MISSING:
      'Submit all required evidence before requesting acceptance.',
    WORKSPACE_ACCESS_DENIED:
      'Choose a workspace your account is authorized to access.',
  };
  if (code && messages[code]) return messages[code];
  if (code && /^(ENFORCEMENT_|PERMISSION_|CATALOGUE_)/.test(code))
    return 'Your account is not authorized to complete this action.';
  return 'The request could not be completed. Please try again or contact support.';
}
