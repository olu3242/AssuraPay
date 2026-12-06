import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function SettingsPage({ params }: { params: { section?: string[] } }) {
  return (
    <TrustConsole
      section={params.section?.at(-1) ?? 'profile'}
      permissions={['audit.read']}
    />
  );
}

export default withPageIdentity(SettingsPage);
