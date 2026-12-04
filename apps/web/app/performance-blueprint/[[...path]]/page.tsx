import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { LifecycleConsole } from '../../components/lifecycle-console';
async function LifecyclePage() {
  return (
    <main className="shell">
      <p className="eyebrow">AssuraPay workspace</p>
      <h1>Delivery plan</h1>
      <p className="lead">
        Define scope, deliverables, milestones and completion rules.
      </p>
      <LifecycleConsole stage="planning" />
    </main>
  );
}

export default withPageIdentity(LifecyclePage);
