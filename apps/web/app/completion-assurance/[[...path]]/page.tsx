import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { LifecycleConsole } from '../../components/lifecycle-console';
async function LifecyclePage({
  searchParams,
}: {
  searchParams: Promise<{ contract?: string | string[] }>;
}) {
  const { contract } = await searchParams;
  const contractId = typeof contract === 'string' ? contract : undefined;
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay workspace</p>
      <h1>Acceptance and certification</h1>
      <p className="lead">
        Inspect the work, record acceptance and certify verified completion.
      </p>
      <LifecycleConsole
        stage="completion"
        contractId={contractId}
        key={contractId ?? 'standalone'}
      />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
