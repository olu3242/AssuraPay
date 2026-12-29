import { PageIntro } from '../../components/page-intro';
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
      <PageIntro category="AssuraPay workspace" title="Payments and reconciliation">
        Prepare authorized instructions and reconcile provider-confirmed
        outcomes.
      </PageIntro>
      <LifecycleConsole
        stage="finance"
        contractId={contractId}
        key={contractId ?? 'standalone'}
      />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
