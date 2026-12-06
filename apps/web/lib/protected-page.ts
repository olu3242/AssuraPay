import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createElement, type ReactNode } from 'react';
import { ProtectedShell } from '../app/components/protected-shell';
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
export async function requirePageIdentity() {
  const session = await pageSession();
  if (!session) redirect('/auth/sign-in');
  return session;
}
export function withPageIdentity<P extends object>(
  Page: (props: P) => ReactNode | Promise<ReactNode>,
) {
  return async function AuthorizedPage(props: P) {
    await requirePageIdentity();
    return createElement(ProtectedShell, null, await Page(props));
  };
}
