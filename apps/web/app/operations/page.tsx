import { withPageIdentity } from '../../lib/protected-page';
import { OperationalConsole } from '../components/operational-console';
export default withPageIdentity(function OperationsPage() {
  return (
    <main className="shell">
      <div>
        <p className="eyebrow">Workspace operations</p>
        <h1>Workspace operations</h1>
        <p>
          Workflow, delivery and financial exceptions in your active workspace.
        </p>
      </div>
      <OperationalConsole />
    </main>
  );
});
