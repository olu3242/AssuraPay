import { SETUP_SECTIONS } from './setup-contract';

const authenticationReturns = new Set<string>([
  '/invitations/claim',
  '/setup',
  ...SETUP_SECTIONS.map((section) => `/setup/${section}`),
]);

/** Exact internal destinations only: no arbitrary paths, query strings, fragments or URL decoding. */
export function authenticationReturnPath(value: unknown): string | undefined {
  return typeof value === 'string' && authenticationReturns.has(value)
    ? value
    : undefined;
}

export function authenticationSignInPath(returnTo: unknown): string {
  const destination = authenticationReturnPath(returnTo);
  return destination
    ? `/auth/sign-in?next=${encodeURIComponent(destination)}`
    : '/auth/sign-in';
}

export type AuthenticationSession = {
  id: string;
  userId: string;
  status: 'ACTIVE';
  activeWorkspaceId?: string;
  identityAssuranceLevel?: string;
  tenantId?: string;
} & Record<string, unknown>;

/** Validate the server's freshly resolved session, never a client-supplied identity or workspace. */
export function authenticationSession(
  value: unknown,
): AuthenticationSession | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const session = value as Record<string, unknown>;
  const identifier = (entry: unknown) =>
    typeof entry === 'string' && entry.trim().length > 0;
  if (
    !identifier(session.id) ||
    !identifier(session.userId) ||
    session.status !== 'ACTIVE'
  )
    return null;
  for (const field of [
    'activeWorkspaceId',
    'identityAssuranceLevel',
    'tenantId',
  ]) {
    if (session[field] !== undefined && !identifier(session[field]))
      return null;
  }
  return session as AuthenticationSession;
}

/** Invitations resume after sign-in; Setup waits until the user explicitly activates a workspace. */
export function authenticationContinuation(
  returnTo: unknown,
  refreshedSession: unknown,
): string | undefined {
  const destination = authenticationReturnPath(returnTo);
  const session = authenticationSession(refreshedSession);
  if (!destination || !session) return undefined;
  if (destination === '/invitations/claim' || session.activeWorkspaceId)
    return destination;
  return undefined;
}
