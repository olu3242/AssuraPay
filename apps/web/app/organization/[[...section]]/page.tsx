import {
  requirePageIdentity,
  withPageIdentity,
} from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function OrganizationPage({
  params,
}: {
  params: { section?: string[] };
}) {
  return (
    <TrustConsole
      section={params.section?.at(-1) ?? 'organization'}
      permissions={[
        'organization.read',
        'role.administer',
        'permission.read',
        'delegation.read',
      ]}
    />
  );
}

export default withPageIdentity(OrganizationPage);
