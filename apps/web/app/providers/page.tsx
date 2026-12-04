import {
  requirePageIdentity,
  withPageIdentity,
} from '../../lib/protected-page';
import { LifecycleConsole } from '../components/lifecycle-console';
async function ProvidersPage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay workspace</p>
      <h1>Provider sandbox</h1>
      <p className="lead">
        Create and verify sandbox collections and transfer recipients.
        Collection accounts are not institutional escrow. Live payments remain
        disabled.
      </p>
      <LifecycleConsole stage="providers" />
    </main>
  );
}

export default withPageIdentity(ProvidersPage);
