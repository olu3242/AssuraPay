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
      <h1>Payments and reconciliation</h1>
      <p className="lead">
        Prepare authorized instructions and reconcile provider-confirmed
        outcomes.
      </p>
      <LifecycleConsole
        stage="finance"
        contractId={contractId}
        key={contractId ?? 'standalone'}
      />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
