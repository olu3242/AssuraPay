import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createElement, type ReactNode } from 'react';
import { ProtectedShell } from '../app/components/protected-shell';
import {
  authenticationReturnPath,
  authenticationSignInPath,
} from './authentication-return';
export async function pageSession() {
  const token = (await cookies()).get('assurapay_session')?.value;
  if (!token) return undefined;
  try {
    const { trust } = await import('./trust-app');
    return await trust.identity.resolveSession(token);
  } catch {
    return undefined;
  }
}
export async function requirePageIdentity(returnTo?: string) {
  const session = await pageSession();
  if (!session) {
    if (authenticationReturnPath(returnTo))
      redirect(authenticationSignInPath(returnTo));
    redirect('/auth/sign-in');
  }
  return session;
}
export function withPageIdentity<P extends object>(
  Page: (props: P) => ReactNode | Promise<ReactNode>,
  returnTo?:
    string | ((props: P) => string | undefined | Promise<string | undefined>),
) {
  return async function AuthorizedPage(props: P) {
    await requirePageIdentity(
      typeof returnTo === 'function' ? await returnTo(props) : returnTo,
    );
    return createElement(ProtectedShell, null, await Page(props));
  };
}
