import approvedProject from '../../../config/supabase-project.json' with { type: 'json' };

export const APPROVED_SUPABASE_PROJECT = Object.freeze(approvedProject);
export type SupabaseProjectEnvironment = Record<string, string | undefined>;
export class SupabaseProjectError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'SupabaseProjectError';
    this.code = code;
  }
}

/** Public project identifiers only. This never returns or logs credentials. */
export function validateSupabaseProject(
  env: SupabaseProjectEnvironment,
  databaseUrl?: string,
) {
  const expected =
    env.SUPABASE_PROJECT_REF?.trim() || approvedProject.projectRef;
  if (expected !== approvedProject.projectRef)
    throw new SupabaseProjectError('SUPABASE_PROJECT_MISMATCH');
  const urls = [env.SUPABASE_URL, env.VITE_SUPABASE_URL].filter(
    (value): value is string => Boolean(value?.trim()),
  );
  if (!urls.length)
    throw new SupabaseProjectError('SUPABASE_PROJECT_URL_REQUIRED');
  for (const value of urls) {
    let url: URL;
    try {
      url = new URL(value.trim());
    } catch {
      throw new SupabaseProjectError('SUPABASE_PROJECT_URL_INVALID');
    }
    if (
      url.origin !== approvedProject.url ||
      url.pathname !== '/' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new SupabaseProjectError('SUPABASE_PROJECT_MISMATCH');
  }
  if (
    env.VITE_SUPABASE_PROJECT_ID &&
    env.VITE_SUPABASE_PROJECT_ID.trim() !== expected
  )
    throw new SupabaseProjectError('SUPABASE_PROJECT_ALIAS_MISMATCH');
  if (
    env.SUPABASE_PUBLISHABLE_KEY &&
    env.VITE_SUPABASE_PUBLISHABLE_KEY &&
    env.SUPABASE_PUBLISHABLE_KEY.trim() !==
      env.VITE_SUPABASE_PUBLISHABLE_KEY.trim()
  )
    throw new SupabaseProjectError('SUPABASE_PUBLIC_KEY_ALIAS_MISMATCH');
  const databaseUrls = new Set(
    [
      databaseUrl,
      env.DATABASE_URL,
      env.ASSURAPAY_DATABASE_URL,
      env.ASSURAPAY_HOSTED_DATABASE_URL,
    ].filter((value): value is string => Boolean(value?.trim())),
  );
  for (const databaseUrl of databaseUrls) {
    let database: URL;
    try {
      database = new URL(databaseUrl);
    } catch {
      throw new SupabaseProjectError('SUPABASE_DATABASE_URL_INVALID');
    }
    if (!['postgres:', 'postgresql:'].includes(database.protocol))
      throw new SupabaseProjectError('SUPABASE_DATABASE_URL_INVALID');
    const direct = database.hostname.match(
      /^db\.([a-z]{20})\.supabase\.co$/,
    )?.[1];
    const pooled = database.hostname.endsWith('.pooler.supabase.com')
      ? decodeURIComponent(database.username).match(/\.([a-z]{20})$/)?.[1]
      : undefined;
    const reference = direct ?? pooled;
    const local =
      !env.VERCEL_ENV &&
      ['localhost', '127.0.0.1', '[::1]'].includes(database.hostname);
    if (!local && !reference)
      throw new SupabaseProjectError('SUPABASE_DATABASE_PROJECT_UNVERIFIED');
    if (reference && reference !== expected)
      throw new SupabaseProjectError('SUPABASE_DATABASE_PROJECT_MISMATCH');
  }
  return { projectRef: expected, url: approvedProject.url };
}
