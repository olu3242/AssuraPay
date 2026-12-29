import { PageIntro } from '../../components/page-intro';
import Link from 'next/link';
import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { CounterpartyInvitations } from '../../components/counterparty-invitations';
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
      <PageIntro category="AssuraPay workspace" title="Agreements">
        Draft, review and approve the agreement that governs the work.
      </PageIntro>
      <p>
        <Link className="button button--primary" href="/commercial-journey">
          Open commercial journey
        </Link>
      </p>
      <LifecycleConsole
        stage="agreements"
        contractId={contractId}
        key={contractId ?? 'standalone'}
      />
      <CounterpartyInvitations contractId={contractId} />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
