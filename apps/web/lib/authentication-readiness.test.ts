import { afterEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ schemaReady: true }));
vi.mock('./persistence', () => ({ getPersistenceRuntime: async () => ({ config: { deployment: 'persistent-preview' }, adapter: 'postgres', runtimeId: 'fixture', checkReadiness: async () => ({ ready: state.schemaReady, code: state.schemaReady ? 'READY' : 'RUNTIME_MIGRATIONS_PENDING', checkedAt: new Date().toISOString() }) }) }));
import { GET as readiness } from '../app/api/health/ready/route';
import { GET as authentication } from '../app/api/health/authentication/route';
const env = { SUPABASE_URL: 'https://gpqetmxkwrgntbfoyabr.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_private_fixture', SUPABASE_PROJECT_REF: 'gpqetmxkwrgntbfoyabr', IDENTITY_ASSERTION_KEYS: 'test:' + 'a'.repeat(48), IDENTITY_ASSERTION_ACTIVE_KEY_ID: 'test', IDENTITY_ASSERTION_ISSUER: 'test-identity', IDENTITY_ASSERTION_AUDIENCE: 'test-web', PAYMENT_MODE: 'sandbox', PAYMENT_PROVIDER: 'paystack', EMAIL_PROVIDER: 'resend' };
function configure() { for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value); }
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); state.schemaReady = true; });
describe('independent authentication and schema readiness', () => {
  it('accepts core readiness while reporting missing optional financial credentials separately', async () => {
    configure(); const response = await readiness(); const body = await response.json();
    expect(response.status).toBe(200); expect(body.ready).toBe(true); expect(body.optionalIntegrations.ready).toBe(false); expect(body.authentication.ready).toBe(true);
  });
  it('never bypasses schema compatibility even with configured authentication', async () => {
    configure(); state.schemaReady = false; const response = await readiness(); const body = await response.json();
    expect(response.status).toBe(503); expect(body.code).toBe('RUNTIME_MIGRATIONS_PENDING'); expect(body.authentication.ready).toBe(true);
  });
  it('checks the configured provider and confirmation policy without accessing application persistence', async () => {
    configure(); state.schemaReady = false; vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ mailer_autoconfirm: false, external: { email: true }, disable_signup: false })));
    const response = await authentication(); const text = await response.text();
    expect(response.status).toBe(200); expect(text).toContain('AUTHENTICATION_PROVIDER_REACHABLE'); expect(text).toContain('"accountJourneyCertified":false'); expect(text).not.toContain(env.SUPABASE_PUBLISHABLE_KEY); expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('refuses disabled confirmation, rejected keys and provider outages without disclosing response content', async () => {
    configure(); for (const response of [Response.json({ mailer_autoconfirm: true, external: { email: true }, disable_signup: false }), Response.json({ mailer_autoconfirm: false, external: { email: true }, disable_signup: true }), new Response('private upstream detail', { status: 401 })]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response)); const result = await authentication(); expect(result.status).toBe(503); expect(await result.text()).not.toContain('private upstream detail');
    }
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('private connection detail'))); const response = await authentication(); expect(response.status).toBe(503); expect(await response.text()).not.toContain('private connection detail');
  });
});
