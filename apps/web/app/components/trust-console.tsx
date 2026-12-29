import Link from 'next/link';
import { PageIntro } from './page-intro';

const sections: Record<
  string,
  { title: string; description: string; requiredPermission?: string }
> = {
  profile: {
    title: 'My Profile',
    description: 'Manage verified identity attributes.',
  },
  security: {
    title: 'Security',
    description: 'Review assurance, step-up authentication, and recovery.',
  },
  sessions: {
    title: 'Sessions',
    description: 'Review and revoke active sessions.',
  },
  devices: {
    title: 'Trusted Devices',
    description: 'Review device trust without granting authority.',
  },
  workspaces: {
    title: 'Workspaces',
    description: 'Switch only among active memberships.',
  },
  organization: {
    title: 'Organization',
    description: 'Manage the tenant hierarchy.',
    requiredPermission: 'organization.read',
  },
  roles: {
    title: 'Roles',
    description: 'Govern role definitions and assignments.',
    requiredPermission: 'role.administer',
  },
  permissions: {
    title: 'Permissions',
    description: 'Explain effective access and explicit denials.',
    requiredPermission: 'permission.read',
  },
  delegations: {
    title: 'Delegations',
    description: 'Review scoped, expiring delegated authority.',
    requiredPermission: 'delegation.read',
  },
  parties: {
    title: 'Parties',
    description: 'Manage counterparties and masked beneficiary references.',
    requiredPermission: 'party.read',
  },
  verification: {
    title: 'Verification',
    description: 'Review provider-neutral verification evidence.',
    requiredPermission: 'party.verify',
  },
  legal: {
    title: 'Legal Policies',
    description: 'Manage versioned policies and exact acceptances.',
    requiredPermission: 'legal.policy.read',
  },
  consents: {
    title: 'Consents',
    description: 'Review grants and preserved withdrawal history.',
  },
  holds: {
    title: 'Legal Holds',
    description: 'Review active lifecycle restrictions.',
    requiredPermission: 'legal.hold.read',
  },
  audit: {
    title: 'Audit',
    description: 'Inspect append-only integrity-chained evidence.',
    requiredPermission: 'audit.read',
  },
};
export function TrustConsole({
  section,
  permissions = [],
}: {
  section: string;
  permissions?: string[];
}) {
  const model = sections[section] ?? {
    title: section.replaceAll('-', ' '),
    description: 'Review account and workspace controls.',
  };
  const unauthorized =
    model.requiredPermission && !permissions.includes(model.requiredPermission);
  return (
    <main className="page-shell">
      <PageIntro category="Trust & access" title={model.title}>
        {unauthorized
          ? 'Unauthorized — this view requires an applicable permission.'
          : model.description}
      </PageIntro>
      <section className="panel">
        <h2>
          {unauthorized ? 'Access denied' : 'Account and workspace access'}
        </h2>
        <p>
          {unauthorized
            ? 'No data was disclosed. Request access from an authorized workspace administrator.'
            : 'This overview does not display live records. Sign in and activate a workspace to use the account and organization controls.'}
        </p>
        <Link href="/start" className="button button--secondary">
          Open account &amp; workspace
        </Link>
      </section>
    </main>
  );
}
