import { requirePageIdentity, withPageIdentity, } from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function SettingsPage({ params }: {
    params: Promise<{
        section?: string[];
    }>;
}) {
    const resolvedparams = await params;
    return (<TrustConsole section={resolvedparams.section?.at(-1) ?? 'profile'} permissions={['audit.read']}/>);
}
export default withPageIdentity(SettingsPage);
