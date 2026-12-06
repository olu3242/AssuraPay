import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { LifecycleConsole } from '../../components/lifecycle-console';
async function LifecyclePage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay workspace</p>
      <h1>Settlement preparation</h1>
      <p className="lead">
        Assess eligibility, entitlement, invoices and external institutional
        funding.
      </p>
      <LifecycleConsole stage="settlement" />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
