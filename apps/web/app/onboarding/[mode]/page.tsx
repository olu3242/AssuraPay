import { TrustConsole } from '../../components/trust-console'; export default async function OnboardingPage(props: { params: Promise<{ mode: string }> }) {
  const params = await props.params;
  return <TrustConsole section={params.mode === 'organization' ? 'organization' : 'workspaces'} permissions={['organization.read']} />;
}
