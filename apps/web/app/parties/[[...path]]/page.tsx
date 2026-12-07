import { requirePageIdentity, withPageIdentity, } from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function PartiesPage({ params }: {
    params: Promise<{
        path?: string[];
    }>;
}) {
    const resolvedparams = await params;
    const section = resolvedparams.path?.includes('verification')
        ? 'verification'
        : 'parties';
    return (<TrustConsole section={section} permissions={['party.read', 'party.verify']}/>);
}
export default withPageIdentity(PartiesPage);
