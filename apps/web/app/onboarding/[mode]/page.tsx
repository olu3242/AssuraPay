import { BootstrapConsole } from '../../components/bootstrap-console';
import { commercialView } from '../../../lib/commercial-view';

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: { role?: string };
}) {
  return (
    <BootstrapConsole
      mode="onboarding"
      initialView={commercialView(searchParams.role)}
    />
  );
}
