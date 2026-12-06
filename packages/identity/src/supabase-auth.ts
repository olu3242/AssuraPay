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
  verifyAccessToken?(input: { accessToken: string }): Promise<AuthenticationProof>;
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

  private async request(endpoint: string, input: Record<string, unknown>, options: { method?: 'GET' | 'POST' | 'PUT'; accessToken?: string } = {}): Promise<Record<string, unknown>> {
    const { url, key } = this.configuration();
    try {
      const response = await this.transport(`${url}/auth/v1/${endpoint}`, {
        method: options.method ?? 'POST',
        headers: { apikey: key, 'content-type': 'application/json', ...(options.accessToken ? { Authorization: 'Bearer ' + options.accessToken } : {}) },
        ...(options.method === 'GET' ? {} : { body: JSON.stringify(input) }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 429) throw new AuthenticationProviderError('AUTHENTICATION_RATE_LIMITED');
      if (response.status >= 500) throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNAVAILABLE');
      if (!response.ok) throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
      const text = await response.text();
      const body: unknown = text ? JSON.parse(text) : {};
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

  async requestPasswordRecovery(email: string): Promise<void> {
    const env = this.environment();
    let callback: URL;
    try {
      callback = new URL(env.APP_BASE_URL ?? env.ASSURAPAY_APP_URL ?? '');
      if (callback.username || callback.password || callback.search || callback.hash || callback.pathname !== '/' || (callback.protocol !== 'https:' && !(callback.protocol === 'http:' && callback.hostname === 'localhost')))
        throw new Error('INVALID_RECOVERY_ORIGIN');
    } catch { throw new AuthenticationProviderError('AUTHENTICATION_PROVIDER_UNCONFIGURED'); }
    callback.pathname = '/auth/recovery';
    try { await this.request('recover?redirect_to=' + encodeURIComponent(callback.href), { email: email.trim().toLowerCase() }); }
    catch (error) { if (!(error instanceof AuthenticationProviderError) || error.code !== 'AUTHENTICATION_DENIED') throw error; }
  }

  async verifyAccessToken(input: { accessToken: string }): Promise<AuthenticationProof> {
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(input.accessToken) || input.accessToken.length > 8192)
      throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
    // The provider verifies the token before any claim is read; decoding alone grants no authority.
    const user = await this.request('user', {}, { method: 'GET', accessToken: input.accessToken });
    let claims: { sub?: unknown; exp?: unknown };
    try { claims = JSON.parse(Buffer.from(input.accessToken.split('.')[1], 'base64url').toString('utf8')); }
    catch { throw new AuthenticationProviderError('AUTHENTICATION_DENIED'); }
    if (typeof user.id !== 'string' || user.id !== claims.sub || typeof user.email !== 'string' || typeof user.email_confirmed_at !== 'string' || !Number.isFinite(Date.parse(user.email_confirmed_at)) || typeof claims.exp !== 'number' || !Number.isSafeInteger(claims.exp * 1000) || claims.exp * 1000 > 8_640_000_000_000_000 || claims.exp * 1000 <= Date.now())
      throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
    return { provider: 'supabase', subject: user.id, email: user.email.trim().toLowerCase(), emailVerified: true, expiresAt: new Date(claims.exp * 1000).toISOString() };
  }

  async exchangeRecoveryProof(tokenHash: string): Promise<{ accessToken: string }> {
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(tokenHash)) throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
    const body = await this.request('verify', { token_hash: tokenHash, type: 'recovery' });
    if (typeof body.access_token !== 'string' || !body.access_token) throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
    return { accessToken: body.access_token };
  }

  async updatePassword(input: { accessToken: string; password: string }): Promise<void> {
    if (typeof input.password !== 'string' || input.password.length < 12 || input.password.length > 4096)
      throw new AuthenticationProviderError('AUTHENTICATION_DENIED');
    await this.request('user', { password: input.password }, { method: 'PUT', accessToken: input.accessToken });
    await this.request('logout?scope=global', {}, { accessToken: input.accessToken });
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
