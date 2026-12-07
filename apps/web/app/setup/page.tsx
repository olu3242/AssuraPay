import { withPageIdentity } from '../../lib/protected-page';
import { OrganizationSetup } from '../components/organization-setup';

async function SetupPage() {
  return <OrganizationSetup />;
}

export default withPageIdentity(SetupPage, '/setup');
