import { describe, expect, it } from 'vitest';
import { rootCertificates } from 'node:tls';
import { createPostgresPool } from './postgres-client';

describe('verified database certificate configuration', () => {
  it('refuses a custom trust anchor with unverified TLS before opening a connection', () => {
    expect(() =>
      createPostgresPool({
        databaseUrl: 'postgres://app:private@localhost/test',
        ssl: 'require',
        sslCaCertificate: rootCertificates[0],
      }),
    ).toThrow('POSTGRES_CA_REQUIRES_VERIFICATION');
  });
  it('rejects malformed certificates without echoing certificate or connection input', () => {
    expect(() =>
      createPostgresPool({
        databaseUrl: 'postgres://app:private@localhost/test',
        ssl: 'verify-full',
        sslCaCertificate: 'invalid-secret-input',
      }),
    ).toThrow(
      'POSTGRES_CA_INVALID: a valid certificate authority PEM is required',
    );
  });
});
