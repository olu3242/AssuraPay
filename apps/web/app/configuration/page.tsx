import {
  requirePageIdentity,
  withPageIdentity,
} from '../../lib/protected-page';
import { ConfigurationConsole } from '../components/configuration-console';
async function ConfigurationPage() {
  return (
    <main className="shell">
      <p className="eyebrow">Platform administration</p>
      <h1>Configuration Center</h1>
      <p className="lead">
        Adapt your business process through governed, versioned configuration.
      </p>
      <ConfigurationConsole />
    </main>
  );
}

export default withPageIdentity(ConfigurationPage);
