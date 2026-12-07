import { validateSupabaseProject } from './supabase-project';

export class AuthenticationConfigurationError extends Error {
  constructor(readonly code: string) { super(code); this.name = 'AuthenticationConfigurationError'; }
}

/** Server configuration only. Callers must never serialize the returned key. */
export function loadSupabaseAuthenticationConfig(env: Record<string, string | undefined>) {
  if (!env.SUPABASE_URL?.trim()) throw new AuthenticationConfigurationError('AUTH_CONFIG_URL_REQUIRED');
  let url: URL;
  try { url = new URL(env.SUPABASE_URL.trim()); }
  catch { throw new AuthenticationConfigurationError('AUTH_CONFIG_URL_INVALID'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new AuthenticationConfigurationError('AUTH_CONFIG_URL_INVALID');
  const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!key) throw new AuthenticationConfigurationError('AUTH_CONFIG_KEY_REQUIRED');
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) throw new AuthenticationConfigurationError('AUTH_CONFIG_KEY_INVALID');
  if (env.SUPABASE_PROJECT_REF || env.VERCEL_ENV) validateSupabaseProject(env);
  return { url: url.origin, key };
}

/** Safe for readiness, build reports and administrator logs: no values or fingerprints. */
export function authenticationConfigurationReadiness(env: Record<string, string | undefined>) {
  try { loadSupabaseAuthenticationConfig(env); return { ready: true, code: 'AUTHENTICATION_CONFIGURATION_READY' }; }
  catch (error) { return { ready: false, code: error instanceof Error && 'code' in error && typeof error.code === 'string' && /^(AUTH_CONFIG_|SUPABASE_)[A-Z_]+$/.test(error.code) ? error.code : 'AUTHENTICATION_CONFIGURATION_REQUIRED' }; }
}
