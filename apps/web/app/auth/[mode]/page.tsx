import { BootstrapConsole } from '../../components/bootstrap-console';
import { commercialView } from '../../../lib/commercial-view';

export default function AuthPage({
  params,
  searchParams,
}: {
  params: { mode: string };
  searchParams: { role?: string };
}) {
  return (
    <BootstrapConsole
      mode={params.mode === 'register' ? 'register' : 'sign-in'}
      initialView={commercialView(searchParams.role)}
    />
  );
}
