import { withPageIdentity } from '../../lib/protected-page';
import { ConversionReport } from '../components/conversion-report';
function ConversionsPage() {
  return (
    <main className="shell">
      <p className="eyebrow">Authorized acquisition reporting</p>
      <h1>Conversion reporting</h1>
      <ConversionReport />
    </main>
  );
}
export default withPageIdentity(ConversionsPage);
