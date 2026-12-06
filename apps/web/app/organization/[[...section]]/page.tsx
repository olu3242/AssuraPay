import { requirePageIdentity, withPageIdentity, } from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function OrganizationPage({ params, }: {
    params: Promise<{
        section?: string[];
    }>;
}) {
    const resolvedparams = await params;
    return (<TrustConsole section={resolvedparams.section?.at(-1) ?? 'organization'} permissions={[
            'organization.read',
            'role.administer',
            'permission.read',
            'delegation.read',
        ]}/>);
}
export default withPageIdentity(OrganizationPage);
