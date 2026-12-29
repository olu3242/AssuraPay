'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type {
  PlatformSetupStatus,
  SetupAccess,
  SetupAudit,
  SetupUsers,
} from '../../lib/setup-contract';
import { AccessAdministration } from './access-administration';
import { BusinessIcon, type IconName } from './business-icon';
import { ConfigurationConsole } from './configuration-console';
import { identityRequest, scopedGet, type ScopedResult } from './scoped-fetch';
import { StatusBadge } from './status-badge';
import styles from './organization-setup.module.css';

const sections = [
  {
    id: 'home',
    title: 'Setup Home',
    group: 'Overview',
    icon: 'home',
    description: 'Your organization, access and administration shortcuts.',
  },
  {
    id: 'company',
    title: 'Company Settings',
    group: 'Administration',
    icon: 'enterprise',
    description: 'Company information, departments and workspace defaults.',
    permission: 'configurations:read',
  },
  {
    id: 'users',
    title: 'Users & Access',
    group: 'Administration',
    icon: 'counterparty',
    description: 'Workspace members, assigned roles and governed access.',
    permission: 'roles:read',
  },
  {
    id: 'security',
    title: 'Security & Credentials',
    group: 'Platform',
    icon: 'compliance',
    description:
      'Deployment credential references and authentication configuration.',
    platformOnly: true,
  },
  {
    id: 'integrations',
    title: 'Integrations',
    group: 'Platform',
    icon: 'integration',
    description: 'Provider configuration and sandbox integration policies.',
    permission: 'configurations:read',
    platformAlternative: true,
  },
  {
    id: 'configuration',
    title: 'Product Configuration',
    group: 'Governance',
    icon: 'configuration',
    description:
      'Branding, objects, agreements, workflows, finance and agents.',
    permission: 'configurations:read',
  },
  {
    id: 'audit',
    title: 'Setup Audit',
    group: 'Governance',
    icon: 'audit',
    description: 'Recorded administrative changes and responsible actors.',
    permission: 'configurations:read',
  },
] as const;

export type SetupSection = (typeof sections)[number]['id'];
export const SETUP_SECTIONS: readonly SetupSection[] = sections.map(
  (section) => section.id,
);
type Section = (typeof sections)[number];
type Resource<T> = { kind: 'loading' } | ScopedResult<T>;
const hrefFor = (section: SetupSection) =>
  section === 'home' ? '/setup' : `/setup/${section}`;

function canOpen(section: Section, access: SetupAccess) {
  if ('platformOnly' in section) return access.platformAdministrator;
  if ('platformAlternative' in section && access.platformAdministrator)
    return true;
  return (
    !('permission' in section) ||
    access.permissions.includes(section.permission)
  );
}

function StateNotice({
  state,
  retry,
}: {
  state: Resource<unknown>;
  retry: () => void;
}) {
  if (state.kind === 'ok') return null;
  const message =
    state.kind === 'loading'
      ? 'Loading your authorized setup information…'
      : state.kind === 'signed-out'
        ? 'Sign in to open Setup.'
        : state.kind === 'forbidden'
          ? 'Your current access does not permit this setup area.'
          : state.kind === 'not-found'
            ? 'This setup information is unavailable in the current workspace.'
            : 'Setup information could not be loaded. Try again or contact your administrator.';
  return (
    <div className={styles.notice} role="status">
      <p>{message}</p>
      {state.kind === 'signed-out' ? (
        <Link href="/start?returnTo=%2Fsetup">Sign in</Link>
      ) : null}
      {state.kind === 'error' || state.kind === 'not-found' ? (
        <button type="button" onClick={retry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

/** The inventory is sanitized server-side. This view never accepts or displays credential values. */
function CredentialInventory({
  inventory,
}: {
  inventory: PlatformSetupStatus;
}) {
  return (
    <>
      <div className={styles.context}>
        <span>
          <strong>{inventory.environment}</strong> environment
        </span>
        <span>Live payments disabled</span>
      </div>
      <p className={styles.muted}>
        Approved authentication project:{' '}
        <code>{inventory.approvedSupabaseProject}</code>
      </p>
      <p className={styles.muted}>{inventory.authorizationBoundary}</p>
      <div className={styles.checks}>
        {inventory.checks.map((check) => (
          <article className={styles.check} key={check.id}>
            <BusinessIcon name={check.ready ? 'verified' : 'risk'} size="sm" />
            <div>
              <strong>{check.label}</strong>
              <p>
                {check.ready
                  ? 'Configuration ready'
                  : 'Configuration needs attention'}
              </p>
              <code>{check.code}</code>
            </div>
          </article>
        ))}
      </div>
      {inventory.credentialGroups.map((group) => (
        <section className={styles.card} key={group.id}>
          <h2>{group.title}</h2>
          <p className={styles.muted}>{group.description}</p>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <caption className={styles.srOnly}>
                {group.title} credential references and configuration status
              </caption>
              <thead>
                <tr>
                  <th scope="col">Credential reference</th>
                  <th scope="col">Purpose</th>
                  <th scope="col">Requirement</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {group.credentials.map((credential) => (
                  <tr key={credential.name}>
                    <th scope="row">
                      <strong>{credential.label}</strong>
                      <code>{credential.name}</code>
                      <small>
                        {credential.classification === 'secret'
                          ? 'Server secret'
                          : credential.classification === 'public'
                            ? 'Public configuration'
                            : 'Configuration'}
                      </small>
                    </th>
                    <td>{credential.purpose}</td>
                    <td>{credential.required ? 'Required' : 'Optional'}</td>
                    <td>
                      <span
                        className={styles.status}
                        data-status={credential.status}
                      >
                        {credential.status === 'configured'
                          ? 'Configured'
                          : credential.status === 'invalid'
                            ? 'Needs correction'
                            : 'Not configured'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <div className={styles.notice}>
        <h2>Manage credentials securely</h2>
        <p>
          Credential values remain in the deployment secret store. Configuration
          status does not certify provider connectivity, email delivery or
          financial authorization.
        </p>
        <a
          className="button"
          href={inventory.secretStore.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open {inventory.secretStore.label}
          <BusinessIcon name="integration" size="sm" />
        </a>
      </div>
    </>
  );
}

export function OrganizationSetup({
  section = 'home',
}: {
  section?: SetupSection;
}) {
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [access, setAccess] = useState<Resource<SetupAccess>>({
    kind: 'loading',
  });
  const [users, setUsers] = useState<Resource<SetupUsers>>({ kind: 'loading' });
  const [audit, setAudit] = useState<Resource<SetupAudit>>({ kind: 'loading' });
  const [platform, setPlatform] = useState<Resource<PlatformSetupStatus>>({
    kind: 'loading',
  });
  const selected = sections.find((entry) => entry.id === section)!;
  const retry = () => setAttempt((value) => value + 1);

  useEffect(() => {
    let current = true;
    setAccess({ kind: 'loading' });
    setUsers({ kind: 'loading' });
    setAudit({ kind: 'loading' });
    setPlatform({ kind: 'loading' });
    void (async () => {
      const result = await identityRequest<SetupAccess>('/api/v1/setup');
      if (!current) return;
      setAccess(result);
      if (result.kind !== 'ok') return;
      const value = result.value;
      if (
        section === 'users' &&
        value.activeWorkspace &&
        value.permissions.includes('roles:read')
      ) {
        const members = await scopedGet<SetupUsers>('/api/v1/setup/users');
        if (current) setUsers(members);
      }
      if (
        section === 'audit' &&
        value.activeWorkspace &&
        value.permissions.includes('configurations:read')
      ) {
        const events = await scopedGet<SetupAudit>('/api/v1/setup/audit');
        if (current) setAudit(events);
      }
      if (
        (section === 'security' || section === 'integrations') &&
        value.platformAdministrator
      ) {
        const inventory = await identityRequest<PlatformSetupStatus>(
          '/api/v1/setup/platform',
        );
        if (current) setPlatform(inventory);
      }
    })();
    return () => {
      current = false;
    };
  }, [section, attempt]);

  const permitted =
    access.kind === 'ok'
      ? sections.filter((entry) => canOpen(entry, access.value))
      : [];
  const search = query.trim().toLowerCase();
  const matches = permitted.filter((entry) =>
    `${entry.title} ${entry.description} ${entry.group}`
      .toLowerCase()
      .includes(search),
  );
  const workspace = access.kind === 'ok' ? access.value.activeWorkspace : null;
  const allowed = access.kind === 'ok' && canOpen(selected, access.value);
  const needsWorkspace = !['home', 'security', 'integrations'].includes(
    section,
  );

  return (
    <main className={styles.page} data-testid="organization-setup">
      <div className={styles.header}>
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Setup</h1>
          <p className={styles.muted}>
            Configure your organization, manage access and review governed
            changes.
          </p>
        </div>
        {access.kind === 'ok' ? (
          <div className={styles.workspace} data-testid="setup-context">
            <span>Active workspace</span>
            <strong>{workspace?.name || 'No workspace selected'}</strong>
            <small>
              {access.value.platformAdministrator
                ? 'Platform administrator'
                : 'Workspace access'}
            </small>
          </div>
        ) : null}
      </div>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <label className={styles.search}>
            <span>Quick Find</span>
            <span className={styles.searchInput}>
              <BusinessIcon name="search" size="sm" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Quick Find Setup"
              />
            </span>
          </label>
          <nav aria-label="Setup areas">
            {['Overview', 'Administration', 'Platform', 'Governance'].map(
              (group) => {
                const entries = matches.filter(
                  (entry) => entry.group === group,
                );
                return entries.length ? (
                  <div className={styles.navGroup} key={group}>
                    <h2>{group}</h2>
                    {entries.map((entry) => (
                      <Link
                        key={entry.id}
                        href={hrefFor(entry.id)}
                        aria-current={entry.id === section ? 'page' : undefined}
                      >
                        <BusinessIcon name={entry.icon as IconName} size="sm" />
                        {entry.title}
                      </Link>
                    ))}
                  </div>
                ) : null;
              },
            )}
          </nav>
          {access.kind === 'ok' && !matches.length ? (
            <p className={styles.muted} role="status">
              No setup areas match your search.
            </p>
          ) : null}
          <Link href="/start" className={styles.accountLink}>
            <BusinessIcon name="exchange" size="sm" />
            Account & workspace
          </Link>
        </aside>
        <div className={styles.content}>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link href="/setup">Setup</Link>
            {section !== 'home' ? (
              <>
                <BusinessIcon name="chevron-right" size="sm" />
                <span aria-current="page">{selected.title}</span>
              </>
            ) : null}
          </nav>
          <div className={styles.sectionHeading}>
            <BusinessIcon name={selected.icon as IconName} />
            <div>
              <h2>{selected.title}</h2>
              <p className={styles.muted}>{selected.description}</p>
            </div>
          </div>
          <StateNotice state={access} retry={retry} />
          {access.kind === 'ok' && !allowed ? (
            <StateNotice state={{ kind: 'forbidden' }} retry={retry} />
          ) : null}
          {allowed && needsWorkspace && !workspace ? (
            <div className={styles.notice}>
              <p>Select an active workspace to manage this setup area.</p>
              <Link href="/start">Choose a workspace</Link>
            </div>
          ) : null}
          {allowed && access.kind === 'ok' ? (
            <>
              {section === 'home' ? (
                <>
                  <section className={styles.card}>
                    <h2>Your administration context</h2>
                    <dl className={styles.details}>
                      <div>
                        <dt>Workspace</dt>
                        <dd>{workspace?.name || 'No workspace selected'}</dd>
                      </div>
                      <div>
                        <dt>Platform administration</dt>
                        <dd>
                          {access.value.platformAdministrator
                            ? 'Authorized'
                            : 'Not assigned'}
                        </dd>
                      </div>
                    </dl>
                    <p className={styles.muted}>
                      Available setup areas reflect your current permissions.
                      Changes apply to the selected workspace unless explicitly
                      marked as platform configuration.
                    </p>
                    {!workspace ? (
                      <Link href="/start">Choose or create a workspace</Link>
                    ) : null}
                  </section>
                  <div className={styles.shortcuts}>
                    {permitted
                      .filter((entry) => entry.id !== 'home')
                      .map((entry) => (
                        <Link
                          href={hrefFor(entry.id)}
                          className={styles.shortcut}
                          key={entry.id}
                        >
                          <BusinessIcon name={entry.icon as IconName} />
                          <strong>{entry.title}</strong>
                          <span>{entry.description}</span>
                          <BusinessIcon name="chevron-right" size="sm" />
                        </Link>
                      ))}
                  </div>
                </>
              ) : null}
              {section === 'company' && workspace ? (
                <ConfigurationConsole
                  kind="organization"
                  permissionKeys={access.value.permissions}
                  showAccessAdministration={false}
                />
              ) : null}
              {section === 'configuration' && workspace ? (
                <ConfigurationConsole
                  permissionKeys={access.value.permissions}
                  showAccessAdministration={false}
                />
              ) : null}
              {section === 'users' && workspace ? (
                <>
                  <StateNotice state={users} retry={retry} />
                  {users.kind === 'ok' ? (
                    <>
                      {users.value.members.length ? (
                        <div className={styles.tableScroll}>
                          <table className={styles.table}>
                            <caption>Members of {workspace.name}</caption>
                            <thead>
                              <tr>
                                <th scope="col">Member</th>
                                <th scope="col">Membership</th>
                                <th scope="col">Assigned roles</th>
                                <th scope="col">Effective permissions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {users.value.members.map((member) => (
                                <tr key={member.userId}>
                                  <th scope="row">
                                    {member.displayName}
                                    <small>{member.userId}</small>
                                  </th>
                                  <td>
                                    <StatusBadge status={member.status} />
                                  </td>
                                  <td>
                                    {member.roles.length
                                      ? member.roles
                                          .join(', ')
                                          .replaceAll('_', ' ')
                                      : 'No role assigned'}
                                  </td>
                                  <td>{member.permissionCount}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className={styles.notice}>
                          <p>No workspace members were returned.</p>
                        </div>
                      )}
                      {access.value.permissions.includes('roles:assign') ? (
                        <AccessAdministration
                          members={users.value.members}
                          showOrganizationForm={false}
                          onChange={retry}
                        />
                      ) : (
                        <p className={styles.muted}>
                          Your current access permits viewing members. Role
                          assignment requires an authorized workspace
                          administrator.
                        </p>
                      )}
                    </>
                  ) : null}
                </>
              ) : null}
              {section === 'security' || section === 'integrations' ? (
                <>
                  {access.value.platformAdministrator ? (
                    <>
                      <StateNotice state={platform} retry={retry} />
                      {platform.kind === 'ok' ? (
                        <CredentialInventory inventory={platform.value} />
                      ) : null}
                    </>
                  ) : null}
                  {section === 'integrations' &&
                  workspace &&
                  access.value.permissions.includes('configurations:read') ? (
                    <section className={styles.card}>
                      <h2>Workspace integration policy</h2>
                      <p className={styles.muted}>
                        Create governed provider references for this workspace.
                        Sandbox operation and independent approval remain
                        mandatory.
                      </p>
                      <ConfigurationConsole
                        kind="integration"
                        permissionKeys={access.value.permissions}
                        showAccessAdministration={false}
                      />
                    </section>
                  ) : null}
                  {section === 'integrations' &&
                  !access.value.platformAdministrator &&
                  !workspace ? (
                    <div className={styles.notice}>
                      <p>
                        Select a workspace to configure its integration policy.
                      </p>
                      <Link href="/start">Choose a workspace</Link>
                    </div>
                  ) : null}
                </>
              ) : null}
              {section === 'audit' && workspace ? (
                <>
                  <StateNotice state={audit} retry={retry} />
                  {audit.kind === 'ok' ? (
                    audit.value.events.length ? (
                      <div className={styles.tableScroll}>
                        <table className={styles.table}>
                          <caption>
                            Recorded setup changes in {workspace.name}
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">Event</th>
                              <th scope="col">Actor</th>
                              <th scope="col">Record</th>
                              <th scope="col">Recorded</th>
                            </tr>
                          </thead>
                          <tbody>
                            {audit.value.events.map((event) => (
                              <tr key={event.id}>
                                <th scope="row">{event.eventType}</th>
                                <td>{event.actorId}</td>
                                <td>
                                  {event.aggregateType}
                                  <small>{event.aggregateId}</small>
                                </td>
                                <td>
                                  <time dateTime={event.createdAt}>
                                    {new Date(event.createdAt).toLocaleString()}
                                  </time>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className={styles.notice}>
                        <p>No setup changes are recorded in this workspace.</p>
                      </div>
                    )
                  ) : null}
                  {access.value.permissions.includes('flow-relay:read') ? (
                    <p>
                      <Link href="/operations">Open workspace operations</Link>
                    </p>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
