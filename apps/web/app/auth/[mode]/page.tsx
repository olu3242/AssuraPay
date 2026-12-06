import { BootstrapConsole } from '../../components/bootstrap-console';
import { PasswordRecoveryConsole } from '../../components/password-recovery-console';
export const metadata = { referrer: 'no-referrer' as const, robots: { index: false, follow: false } };
export default function AuthPage({
  params,
  searchParams,
}: {
  params: { mode: string };
  searchParams: Record<string, string | string[] | undefined>;
}) {
  if (params.mode === 'forgot-password' || params.mode === 'recovery') return <PasswordRecoveryConsole reset={params.mode === 'recovery'} />;
  const invitationRole =
    searchParams.next === '/invitations/claim' &&
    (searchParams.persona === 'buyer' || searchParams.persona === 'seller')
      ? searchParams.persona
      : undefined;
  return <BootstrapConsole invitationRole={invitationRole} />;
}
