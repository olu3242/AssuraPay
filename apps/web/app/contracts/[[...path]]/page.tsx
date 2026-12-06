import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { CounterpartyInvitations } from '../../components/counterparty-invitations';
import { LifecycleConsole } from '../../components/lifecycle-console';
async function LifecyclePage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay workspace</p>
      <h1>Agreements</h1>
      <p className="lead">
        Draft, review and approve the agreement that governs the work.
      </p>
      <LifecycleConsole stage="agreements" />
      <CounterpartyInvitations />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
