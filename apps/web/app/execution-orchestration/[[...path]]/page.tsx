import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { LifecycleConsole } from '../../components/lifecycle-console';
async function LifecyclePage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay workspace</p>
      <h1>Delivery</h1>
      <p className="lead">
        Assign work, submit evidence and record acceptance tests.
      </p>
      <LifecycleConsole stage="delivery" />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
