import { describe, expect, it, vi } from 'vitest';
import { authenticationErrorResponse, serviceErrorResponse, userFacingServiceError, userFacingServiceFailure } from './service-errors';
describe('sanitized service failures', () => {
  it('reports revoked, expired and inactive sessions as a non-cacheable generic 401', async () => {
    for (const code of ['SESSION_INVALID', 'IDENTITY_INACTIVE']) {
      const response = serviceErrorResponse(new Error(code))!;
      expect(response.status).toBe(401);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'UNAUTHENTICATED' });
    }
  });
  it('returns a retryable service failure while logging only a bounded diagnostic code', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      for (const failure of [
        'RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED',
        'RUNTIME_SCHEMA_INCOMPATIBLE: private Windows path and SQL',
        'PERSISTENCE_CONFIG_PROJECT_MISMATCH: credential-value',
      ]) {
        const response = serviceErrorResponse(new Error(failure))!;
        expect(response.status).toBe(503);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.json()).toEqual({
          error: 'SERVICE_UNAVAILABLE',
          message:
            'AssuraPay is temporarily unavailable. Please try again later.',
        });
      }
      expect(JSON.stringify(log.mock.calls)).not.toMatch(
        /credential-value|Windows path|SQL/,
      );
      expect(JSON.stringify(log.mock.calls)).toContain(
        'RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED',
      );
    } finally {
      log.mockRestore();
    }
  });
  it('preserves stable authorization/authentication refusals and hides unknown internals', () => {
    expect(
      serviceErrorResponse(new Error('AUTHENTICATION_DENIED')),
    ).toBeUndefined();
    expect(userFacingServiceError('AUTHENTICATION_DENIED')).toContain(
      'email confirmation',
    );
    expect(
      userFacingServiceError('RUNTIME_MIGRATIONS_DIRECTORY_REQUIRED'),
    ).not.toContain('RUNTIME_');
    expect(userFacingServiceError('private path or SQL')).not.toContain(
      'private path',
    );
  });
  it('correlates account-service failures without exposing error objects or configured values', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const error = Object.assign(new Error('AUTHENTICATION_PROVIDER_UNCONFIGURED'), { diagnosticCode: 'AUTH_CONFIG_KEY_REQUIRED', cause: new Error('private URL and credential'), providerResponse: 'private provider payload' });
      const response = authenticationErrorResponse(error, 'support-request-123')!;
      const body = await response.json();
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('retry-after')).toBe('60');
      expect(response.headers.get('x-correlation-id')).toBe('support-request-123');
      expect(body).toEqual({ error: 'AUTHENTICATION_PROVIDER_UNCONFIGURED', message: 'Account services are temporarily unavailable. Please try again later.', correlationId: 'support-request-123' });
      expect(JSON.parse(log.mock.calls[0][0])).toEqual({ component: 'authentication-boundary', event: 'authentication.unavailable', code: 'AUTHENTICATION_PROVIDER_UNCONFIGURED', correlationId: 'support-request-123', diagnosticCode: 'AUTH_CONFIG_KEY_REQUIRED' });
      expect(JSON.stringify([body, log.mock.calls])).not.toMatch(/private|credential|providerResponse/);
      expect(userFacingServiceFailure(body)).toBe('Account services are temporarily unavailable. Please try again later. Reference: support-request-123.');
    } finally { log.mockRestore(); }
  });
  it('replaces malformed correlation headers and preserves account refusal status semantics', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      for (const [code, status] of [['AUTHENTICATION_DENIED', 401], ['AUTHENTICATION_RATE_LIMITED', 429], ['AUTHENTICATION_PROVIDER_UNAVAILABLE', 503]] as const) {
        const response = authenticationErrorResponse(Object.assign(new Error(code), { diagnosticCode: 'AUTH_CONFIG_KEY_REQUIRED: private credential' }), 'https://private.invalid/key?secret')!;
        const body = await response.json();
        expect(response.status).toBe(status);
        expect(body.correlationId).toMatch(/^[a-f0-9-]{36}$/);
        expect(body.correlationId).toBe(response.headers.get('x-correlation-id'));
        expect(body.message).not.toContain('AUTHENTICATION_');
        expect(JSON.stringify(body)).not.toContain('private.invalid');
        expect(response.headers.get('set-cookie')).toBeNull();
      }
      expect(log).toHaveBeenCalledOnce();
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/private|credential|diagnosticCode/);
      expect(authenticationErrorResponse(new Error('PERMISSION_DENIED'))).toBeUndefined();
    } finally { log.mockRestore(); }
  });
  it('correlates infrastructure failures on account routes while keeping diagnostics server-side', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const response = serviceErrorResponse(new Error('RUNTIME_MIGRATIONS_PENDING: private database detail'), 'auth-request-456')!;
      const body = await response.json();
      expect(body).toMatchObject({ error: 'SERVICE_UNAVAILABLE', correlationId: 'auth-request-456' });
      expect(body.message).not.toMatch(/RUNTIME_|database/);
      expect(response.headers.get('x-correlation-id')).toBe('auth-request-456');
      expect(JSON.stringify(log.mock.calls)).toContain('RUNTIME_MIGRATIONS_PENDING');
      expect(JSON.stringify(log.mock.calls)).not.toContain('private database detail');
      expect(userFacingServiceFailure({ error: 'AUTHENTICATION_PROVIDER_UNCONFIGURED', correlationId: 'private header/value' })).not.toMatch(/AUTHENTICATION_|private header/);
    } finally { log.mockRestore(); }
  });
});
