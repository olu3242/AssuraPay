import { rootCertificates } from 'node:tls';
import { describe, expect, it, vi } from 'vitest';
import type { SchemaCompatibility } from '@assurapay/database';
import { validateHostedEnvironment } from './validate-hosted-environment';

const approved = 'gpqetmxkwrgntbfoyabr';
const environment = () => ({
  VERCEL_ENV: 'preview', NODE_ENV: 'production', ASSURAPAY_DEPLOYMENT: 'persistent-preview',
  SUPABASE_PROJECT_REF: approved, SUPABASE_URL: `https://${approved}.supabase.co`, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_contract_test',
  DATABASE_URL: `postgres://preview:private-password@db.${approved}.supabase.co/postgres`,
  ASSURAPAY_HOSTED_DATABASE_URL: `postgres://preview:private-password@db.${approved}.supabase.co/postgres`,
  ASSURAPAY_DATABASE_SSL: 'verify-full', ASSURAPAY_DATABASE_CA_CERT: rootCertificates[0],
  IDENTITY_ASSERTION_KEYS: 'contract:' + 's'.repeat(64), IDENTITY_ASSERTION_ACTIVE_KEY_ID: 'contract',
  IDENTITY_ASSERTION_ISSUER: 'contract-issuer', IDENTITY_ASSERTION_AUDIENCE: 'contract-audience',
  APP_BASE_URL: 'https://app.example.test', LIVE_PAYMENTS_ENABLED: 'false', PAYMENT_MODE: 'sandbox',
});
const compatible = (): SchemaCompatibility => ({ compatible: true, pending: [], pendingRequired: [], divergent: [], missingTables: [] });
const probes = () => ({ transport: vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ external: { email: true }, disable_signup: false, mailer_autoconfirm: false })), schema: vi.fn().mockImplementation(async () => compatible()) });

describe('hosted predeployment environment contract', () => {
  it('identifies local builds without accessing hosted credentials or networks', async () => {
    const probe = probes();
    const report = await validateHostedEnvironment({ NODE_ENV: 'production', SUPABASE_URL: 'invalid' }, [], probe);
    expect(report).toMatchObject({ ready: true, code: 'LOCAL_BUILD_PROFILE', profile: 'LOCAL_BUILD' });
    expect(probe.transport).not.toHaveBeenCalled(); expect(probe.schema).not.toHaveBeenCalled();
  });

  it('requires canonical authentication variables even when legacy values are present', async () => {
    for (const change of [
      { SUPABASE_URL: undefined, VITE_SUPABASE_URL: `https://${approved}.supabase.co`, code: 'AUTH_CONFIG_URL_REQUIRED' },
      { SUPABASE_PUBLISHABLE_KEY: undefined, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_legacy', code: 'AUTH_CONFIG_KEY_REQUIRED' },
      { SUPABASE_PROJECT_REF: undefined, code: 'HOSTED_PROJECT_REF_REQUIRED' },
    ]) {
      const { code, ...values } = change; const probe = probes();
      expect(await validateHostedEnvironment({ ...environment(), ...values }, [], probe)).toMatchObject({ ready: false, code });
      expect(probe.transport).not.toHaveBeenCalled(); expect(probe.schema).not.toHaveBeenCalled();
    }
  });

  it('refuses mixed-project and conflicting legacy aliases before transmitting credentials', async () => {
    for (const change of [
      { VITE_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', code: 'SUPABASE_PROJECT_MISMATCH' },
      { VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_different', code: 'SUPABASE_PUBLIC_KEY_ALIAS_MISMATCH' },
      { ASSURAPAY_DATABASE_URL: 'postgres://preview:private-password@db.aaaaaaaaaaaaaaaaaaaa.supabase.co/postgres', code: 'SUPABASE_DATABASE_PROJECT_MISMATCH' },
      { ASSURAPAY_HOSTED_DATABASE_URL: 'postgres://preview:private-password@db.aaaaaaaaaaaaaaaaaaaa.supabase.co/postgres', code: 'SUPABASE_DATABASE_PROJECT_MISMATCH' },
    ]) {
      const { code, ...values } = change; const probe = probes();
      const report = await validateHostedEnvironment({ ...environment(), ...values }, [], probe);
      expect(report).toMatchObject({ ready: false, code });
      expect(JSON.stringify(report)).not.toMatch(/private-password|aaaaaaaaaaaaaaaaaaaa|sb_publishable_different/);
      expect(probe.transport).not.toHaveBeenCalled();
    }
  });

  it('requires verified TLS, a parseable CA, durable storage and enabled schema checks', async () => {
    for (const change of [
      { ASSURAPAY_DATABASE_CA_CERT: undefined, code: 'HOSTED_DATABASE_CA_REQUIRED' },
      { ASSURAPAY_DATABASE_CA_CERT: 'private invalid certificate', code: 'HOSTED_DATABASE_CA_INVALID' },
      { ASSURAPAY_DATABASE_SSL: 'require', code: 'HOSTED_VERIFIED_TLS_REQUIRED' },
      { ASSURAPAY_DEPLOYMENT: 'development', code: 'HOSTED_DURABLE_POSTGRES_REQUIRED' },
      { ASSURAPAY_VERIFY_MIGRATIONS: 'false', code: 'HOSTED_SCHEMA_VERIFICATION_REQUIRED' },
      { IDENTITY_ASSERTION_ACCEPT_PROCESS_LOCAL_REPLAY: 'true', code: 'HOSTED_DISTRIBUTED_REPLAY_REQUIRED' },
    ]) {
      const { code, ...values } = change; const probe = probes();
      expect(await validateHostedEnvironment({ ...environment(), ...values }, [], probe)).toMatchObject({ ready: false, code });
      expect(probe.transport).not.toHaveBeenCalled();
    }
  });

  it('accepts core authentication and schema without optional payment or email credentials', async () => {
    const probe = probes();
    const report = await validateHostedEnvironment({ ...environment(), PAYMENT_PROVIDER: 'paystack', EMAIL_PROVIDER: 'resend', VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40) }, [], probe);
    expect(report).toMatchObject({ ready: true, code: 'HOSTED_ENVIRONMENT_READY', gitSha: 'a'.repeat(40), checks: { configuration: true, authentication: true, schema: true } });
    expect(probe.transport).toHaveBeenCalledWith(`https://${approved}.supabase.co/auth/v1/settings`, expect.objectContaining({ cache: 'no-store', redirect: 'error', headers: { apikey: 'sb_publishable_contract_test' } }));
    expect(probe.schema).toHaveBeenCalledOnce();
    expect(JSON.stringify(report)).not.toMatch(/private-password|sb_publishable_|BEGIN CERTIFICATE|contract-issuer/);
  });

  it('fails closed for unavailable or rejecting Auth without leaking provider details', async () => {
    for (const [response, code] of [[401, 'HOSTED_AUTH_KEY_REJECTED'], [503, 'HOSTED_AUTH_UNAVAILABLE']] as const) {
      const probe = probes(); probe.transport.mockResolvedValue(new Response('private provider payload', { status: response }));
      const report = await validateHostedEnvironment(environment(), [], probe);
      expect(report).toMatchObject({ ready: false, code });
      expect(JSON.stringify(report)).not.toContain('private provider payload');
      expect(probe.schema).not.toHaveBeenCalled();
    }
    const probe = probes(); probe.transport.mockRejectedValue(new Error('private network URL and credential'));
    expect(await validateHostedEnvironment(environment(), [], probe)).toMatchObject({ ready: false, code: 'HOSTED_AUTH_UNAVAILABLE' });
  });

  it('requires enabled email signup and confirmation rather than accepting HTTP success alone', async () => {
    for (const [body, code] of [
      [null, 'HOSTED_AUTH_SETTINGS_INVALID'],
      [{ external: { email: true }, disable_signup: true, mailer_autoconfirm: false }, 'HOSTED_EMAIL_AUTH_REQUIRED'],
      [{ external: { email: true }, disable_signup: false, mailer_autoconfirm: true }, 'HOSTED_EMAIL_CONFIRMATION_REQUIRED'],
    ] as const) {
      const probe = probes(); probe.transport.mockResolvedValue(Response.json(body));
      expect(await validateHostedEnvironment(environment(), [], probe)).toMatchObject({ ready: false, code });
      expect(probe.schema).not.toHaveBeenCalled();
    }
  });

  it('refuses pending migrations, divergent checksums and missing tables without attempting repair', async () => {
    const cases: [SchemaCompatibility, string][] = [
      [{ ...compatible(), pending: ['not-applied'] }, 'HOSTED_MIGRATIONS_PENDING'],
      [{ ...compatible(), compatible: false, divergent: ['changed-checksum'] }, 'HOSTED_SCHEMA_INCOMPATIBLE'],
      [{ ...compatible(), compatible: false, missingTables: ['required-table'] }, 'HOSTED_SCHEMA_INCOMPATIBLE'],
    ];
    for (const [schema, code] of cases) {
      const probe = probes(); probe.schema.mockResolvedValue(schema);
      const report = await validateHostedEnvironment(environment(), [], probe);
      expect(report).toMatchObject({ ready: false, code, checks: { configuration: true, authentication: true, schema: false } });
      expect(JSON.stringify(report)).not.toMatch(/not-applied|changed-checksum|required-table/);
    }
    const probe = probes(); probe.schema.mockRejectedValue(new Error('postgres://private:credential@host/db'));
    expect(await validateHostedEnvironment(environment(), [], probe)).toMatchObject({ ready: false, code: 'HOSTED_DATABASE_UNAVAILABLE' });
  });

  it('requires an HTTPS application origin and canonical UAT callback agreement', async () => {
    for (const change of [
      { APP_BASE_URL: 'https://owner:private@app.example.test/', code: 'HOSTED_APP_BASE_URL_INVALID' },
      { APP_BASE_URL: 'https://app.example.test/auth/recovery', code: 'HOSTED_APP_BASE_URL_INVALID' },
      { ASSURAPAY_APP_URL: 'https://other.example.test', code: 'HOSTED_APP_URL_ALIAS_MISMATCH' },
      { VERCEL_GIT_COMMIT_REF: 'feat/financial-performance-certification', code: 'HOSTED_UAT_APP_URL_MISMATCH' },
    ]) {
      const { code, ...values } = change;
      expect(await validateHostedEnvironment({ ...environment(), ...values }, [], probes())).toMatchObject({ ready: false, code });
    }
    expect(await validateHostedEnvironment({ ...environment(), VERCEL_ENV: undefined }, ['--hosted'], probes())).toMatchObject({ ready: true, profile: 'HOSTED_PREDEPLOYMENT' });
    expect(await validateHostedEnvironment({ ...environment(), NODE_ENV: undefined }, [], probes())).toMatchObject({ ready: true });
  });

  it('keeps live payments disabled and reports invalid assertion configuration without key values', async () => {
    for (const change of [{ LIVE_PAYMENTS_ENABLED: 'true' }, { PAYMENT_MODE: 'live' }])
      expect(await validateHostedEnvironment({ ...environment(), ...change }, [], probes())).toMatchObject({ ready: false, code: 'HOSTED_SANDBOX_REQUIRED' });
    const report = await validateHostedEnvironment({ ...environment(), IDENTITY_ASSERTION_KEYS: 'sensitive-id:short', IDENTITY_ASSERTION_ACTIVE_KEY_ID: 'sensitive-id' }, [], probes());
    expect(report).toMatchObject({ ready: false, code: 'ASSERTION_SECRET_TOO_WEAK' });
    expect(JSON.stringify(report)).not.toMatch(/sensitive-id|short/);
  });
});
