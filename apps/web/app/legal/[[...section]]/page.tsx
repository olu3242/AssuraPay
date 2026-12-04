import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function LegalPage({ params }: { params: { section?: string[] } }) {
  const part = params.section?.at(-1) ?? 'legal';
  return (
    <TrustConsole
      section={part === 'policies' ? 'legal' : part}
      permissions={['legal.policy.read', 'legal.hold.read']}
    />
  );
}

export default withPageIdentity(LegalPage);
