import { notFound } from 'next/navigation';
import { withPageIdentity } from '../../../lib/protected-page';
import { SETUP_SECTIONS, type SetupSection } from '../../../lib/setup-contract';
import { OrganizationSetup } from '../../components/organization-setup';

type SetupPageProps = { params: Promise<{ section: string }> };

async function setupSection({ params }: SetupPageProps): Promise<SetupSection> {
  const { section } = await params;
  if (!(SETUP_SECTIONS as readonly string[]).includes(section)) notFound();
  return section as SetupSection;
}

async function SetupSectionPage(props: SetupPageProps) {
  return <OrganizationSetup section={await setupSection(props)} />;
}

export default withPageIdentity(
  SetupSectionPage,
  async (props) => `/setup/${await setupSection(props)}`,
);
