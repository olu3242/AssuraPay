import {
  requirePageIdentity,
  withPageIdentity,
} from '../../lib/protected-page';
import { ProductScenarios } from '../components/product-scenarios';
async function ScenariosPage() {
  return (
    <main className="shell">
      <p className="eyebrow">Illustrative business scenarios</p>
      <h1>Explore commercial outcomes</h1>
      <ProductScenarios />
    </main>
  );
}

export default withPageIdentity(ScenariosPage);
