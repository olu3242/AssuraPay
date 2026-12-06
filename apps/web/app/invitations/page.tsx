import { withPageIdentity } from '../../lib/protected-page';
import { CounterpartyInvitations } from '../components/counterparty-invitations';
async function InvitationsPage() { return <main className="shell"><p className="eyebrow">AssuraPay agreements</p><h1>My invitations</h1><CounterpartyInvitations /></main>; }
export default withPageIdentity(InvitationsPage);
