import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function PartiesPage({ params }: { params: { path?: string[] } }) {
  const section = params.path?.includes('verification')
    ? 'verification'
    : 'parties';
  return (
    <TrustConsole
      section={section}
      permissions={['party.read', 'party.verify']}
    />
  );
}

export default withPageIdentity(PartiesPage);
