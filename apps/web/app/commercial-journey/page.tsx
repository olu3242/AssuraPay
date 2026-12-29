import { withPageIdentity } from '../../lib/protected-page';
import { CommercialJourneyConsole } from '../components/commercial-journey-console';

async function CommercialJourneyPage({
  searchParams,
}: {
  searchParams: Promise<{ contract?: string | string[] }>;
}) {
  const { contract } = await searchParams;
  return (
    <main className="shell">
      <p className="eyebrow">Execution assurance</p>
      <h1>Commercial journey</h1>
      <p className="lead">
        Follow one commitment from agreed terms to verified delivery and
        external settlement.
      </p>
      <CommercialJourneyConsole
        key={typeof contract === 'string' ? contract : 'default'}
        initialContract={typeof contract === 'string' ? contract : ''}
      />
    </main>
  );
}

export default withPageIdentity(CommercialJourneyPage);
