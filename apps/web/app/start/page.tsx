import { BootstrapConsole } from '../components/bootstrap-console';
import { commercialView } from '../../lib/commercial-view';

export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{ advanced?: string; role?: string }>;
}) {
  const params = await searchParams;
  return (
    <BootstrapConsole
      advanced={params.advanced === '1'}
      initialView={commercialView(params.role)}
    />
  );
}
