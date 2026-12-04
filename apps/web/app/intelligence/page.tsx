import {
  requirePageIdentity,
  withPageIdentity,
} from '../../lib/protected-page';
import { ContextualAssistance } from '../components/product-workspace-tools';
import { AgreementIntakePreview } from '../components/agreement-intake-preview';
async function IntelligencePage() {
  return (
    <main className="shell">
      <p className="eyebrow">Agentic intelligence</p>
      <h1>Contextual assistance</h1>
      <p className="lead">
        Connect recommendations to the records and decisions they support.
      </p>
      <ContextualAssistance />
      <section className="card">
        <h2>Agreement intake preview</h2>
        <p>
          Local extraction preview. Publishing an agreement uses the governed
          agreement workflow.
        </p>
        <AgreementIntakePreview />
      </section>
    </main>
  );
}

export default withPageIdentity(IntelligencePage);
