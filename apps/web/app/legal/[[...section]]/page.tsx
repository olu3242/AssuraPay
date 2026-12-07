import { requirePageIdentity, withPageIdentity, } from '../../../lib/protected-page';
import { TrustConsole } from '../../components/trust-console';
async function LegalPage({ params }: {
    params: Promise<{
        section?: string[];
    }>;
}) {
    const resolvedparams = await params;
    const part = resolvedparams.section?.at(-1) ?? 'legal';
    return (<TrustConsole section={part === 'policies' ? 'legal' : part} permissions={['legal.policy.read', 'legal.hold.read']}/>);
}
export default withPageIdentity(LegalPage);
