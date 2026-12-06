import { validateSupabaseProject } from '@assurapay/shared';

/** Engine 01 credential boundary. Provider tokens and passwords never enter persistence. */
export type AuthenticationProof = {
  provider: string;
  subject: string;
  email: string;
  emailVerified: boolean;
  expiresAt: string;
};

export interface AuthenticationProvider {
  authenticate(input: { email: string; password: string }): Promise<AuthenticationProof>;
}

export class AuthenticationProviderError extends Error {
  constructor(readonly code: 'AUTHENTICATION_PROVIDER_UNCONFIGURED' | 'AUTHENTICATION_PROVIDER_UNAVAILABLE' | 'AUTHENTICATION_DENIED' | 'AUTHENTICATION_RATE_LIMITED') {
    super(code);
    this.name = 'AuthenticationProviderError';
  }
}

export class SupabaseAuthenticationProvider implements AuthenticationProvider {
  constructor(
    private readonly environment: () => Record<string, string | undefined>,
    private readonly transport: typeof fetch = fetch,
  ) {}

  private configuration() {
    const env = this.environment();
    const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
    let url: URL;
    try { url = new URL(env.SUPABASE_URL ?? ''); }
    catch { throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNCONFIGURED'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || !key?.startsWith('sb_publishable_'))
      throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNCONFIGURED');
    if (env.SUPABASE_PROJECT_REF || env.VERCEL_ENV) {
      try { validateSupabaseProject(env); }
      catch { throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNCONFIGURED'); }
    }
    return { url: url.origin, key };
  }

  private async request(endpoint: string, input: { email: string; password: string; data?: { display_name: string } }): Promise<Record<string, unknown>> {
    const { url, key } = this.configuration();
    try {
      const response = await this.transport(`${url}/auth/v1/${endpoint}`, {
        method: 'POST',
        headers: { apikey: key, 'content-type': 'application/json' },
        body: JSON.stringify(input),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 429) throw new AuthenticationProviderError('AUTHENTICATION_RATE_LIMITED');
      if (response.status >= 500) throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNAVAILABLE');
      if (!response.ok) throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
      const body: unknown = await response.json();
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNAVAILABLE');
      return body as Record<string, unknown>;
    } catch (error) {
      if (error instanceof AuthenticationProviderError) throw error;
      throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNAVAILABLE');
    }
  }

  async signUp(input: { email: string; password: string; displayName: string }): Promise<void> {
    await this.request('signup', { email: input.email.trim().toLowerCase(), password: input.password, data: { display_name: input.displayName } });
  }

  async authenticate(input: { email: string; password: string }): Promise<AuthenticationProof> {
    if (typeof input.password !== 'string' || !input.password || input.password.length > 4096)
      throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
    const email = input.email.trim().toLowerCase();
    const body = await this.request('token?grant_type=password', { email, password: input.password });
    const user = body.user as Record<string, unknown> | undefined;
    if (!user || typeof user.id !== 'string' || !user.id || user.email !== email || typeof user.email_confirmed_at !== 'string' || !Number.isFinite(Date.parse(user.email_confirmed_at)) || typeof body.access_token !== 'string' || !body.access_token || typeof body.expires_in !== 'number' || !Number.isFinite(body.expires_in) || body.expires_in <= 0)
      throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
    return { provider: 'supabase', subject: user.id, email, emailVerified: true, expiresAt: new Date(Date.now() + Math.min(body.expires_in, 8 * 60 * 60) * 1000).toISOString() };
  }
}
