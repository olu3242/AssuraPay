import { BootstrapConsole } from '../../components/bootstrap-console';
export default function AuthPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const invitationRole =
    searchParams.next === '/invitations/claim' &&
    (searchParams.persona === 'buyer' || searchParams.persona === 'seller')
      ? searchParams.persona
      : undefined;
  return <BootstrapConsole invitationRole={invitationRole} />;
}
