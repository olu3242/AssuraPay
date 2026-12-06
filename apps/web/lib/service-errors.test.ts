import { describe, expect, it, vi } from 'vitest';
import { serviceErrorResponse, userFacingServiceError } from './service-errors';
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
});
