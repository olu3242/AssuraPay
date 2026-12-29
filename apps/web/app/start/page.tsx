import { BootstrapConsole } from '../components/bootstrap-console';
import { commercialView } from '../../lib/commercial-view';

export default function StartPage({
  searchParams,
}: {
  searchParams: { advanced?: string; role?: string };
}) {
  return (
    <BootstrapConsole
      advanced={searchParams.advanced === '1'}
      initialView={commercialView(searchParams.role)}
    />
  );
}
