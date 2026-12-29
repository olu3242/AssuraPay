import { commercialView } from '../../../lib/commercial-view';
import { BootstrapConsole } from '../../components/bootstrap-console';
import { PasswordRecoveryConsole } from '../../components/password-recovery-console';
export const metadata = {
  referrer: 'no-referrer' as const,
  robots: { index: false, follow: false },
};
export default async function AuthPage(props: {
  params: Promise<{ mode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  if (params.mode === 'forgot-password' || params.mode === 'recovery')
    return <PasswordRecoveryConsole reset={params.mode === 'recovery'} />;
  const invitationRole =
    searchParams.next === '/invitations/claim' &&
    (searchParams.persona === 'buyer' || searchParams.persona === 'seller')
      ? searchParams.persona
      : undefined;
  return (
    <BootstrapConsole
      mode={params.mode === 'register' ? 'register' : 'sign-in'}
      invitationRole={invitationRole}
      initialView={commercialView(searchParams.role)}
    />
  );
}
