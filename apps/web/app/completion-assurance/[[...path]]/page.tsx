import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { LifecycleConsole } from '../../components/lifecycle-console';
async function LifecyclePage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay workspace</p>
      <h1>Acceptance and certification</h1>
      <p className="lead">
        Inspect the work, record acceptance and certify verified completion.
      </p>
      <LifecycleConsole stage="completion" />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
