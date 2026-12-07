import {
  PlatformAdministrationService,
  type PermissionGrant,
  type PermissionService,
} from '@assurapay/permissions';
import type { UserIdentity } from '@assurapay/identity';
import type { Membership, Workspace } from '@assurapay/organizations';
import {
  requireActiveWorkspace,
  type AuditRecord,
  type RequestContext,
  type TrustPersistence,
} from '@assurapay/shared';
import { credentialInventory } from './credential-inventory';
import type { SetupAccess, SetupAudit, SetupUsers } from './setup-contract';

type SetupDependencies = {
  store: TrustPersistence;
  permissions: Pick<
    PermissionService,
    'effectiveKeys' | 'requirePermission' | 'evaluate'
  >;
  platform: Pick<PlatformAdministrationService, 'status' | 'require'>;
  environment: () => Record<string, string | undefined>;
};

/** Administrative read models reuse canonical permission evaluation and persistence scopes. */
export function createSetupReaders(dependencies: SetupDependencies) {
  const { store, permissions, platform } = dependencies;
  async function workspace(
    context: RequestContext,
  ): Promise<Workspace | undefined> {
    if (!context.activeWorkspaceId) return undefined;
    requireActiveWorkspace(context);
    const row = (await store.list<Workspace>('trustWorkspaces')).find(
      (entry) =>
        entry.id === context.activeWorkspaceId &&
        entry.tenantId === context.tenantId &&
        entry.status === 'ACTIVE',
    );
    if (!row) throw new Error('SETUP_WORKSPACE_ACCESS_DENIED');
    return row;
  }
  return {
    async access(context: RequestContext): Promise<SetupAccess> {
      const current = await workspace(context);
      const [status, keys] = await Promise.all([
        platform.status(context),
        current ? permissions.effectiveKeys(context) : Promise.resolve([]),
      ]);
      return {
        platformAdministrator: status.isPlatformAdmin,
        activeWorkspace: current
          ? { id: current.id, name: current.name, tenantId: current.tenantId }
          : null,
        permissions: keys,
      };
    },
    async users(context: RequestContext): Promise<SetupUsers> {
      await permissions.requirePermission(context, 'roles:read');
      await workspace(context);
      const [memberships, identities, grants] = await Promise.all([
        store.list<Membership>('memberships'),
        store.list<UserIdentity>('identities'),
        store.list<PermissionGrant>('permissionGrants'),
      ]);
      const now = Date.now();
      const scoped = memberships.filter(
        (entry) => entry.workspaceId === context.activeWorkspaceId,
      );
      const members = await Promise.all(
        scoped.map(async (member) => {
          // The administrator is authorized above. Canonical evaluation supplies effective keys;
          // this projection never creates an assertion or acts as the listed member.
          const keys =
            member.status === 'ACTIVE'
              ? await permissions.effectiveKeys({
                  ...context,
                  actorUserId: member.userId,
                })
              : [];
          const roles = [
            ...new Set(
              grants
                .filter(
                  (grant) =>
                    grant.workspaceId === context.activeWorkspaceId &&
                    grant.userId === member.userId &&
                    grant.sourceType === 'ROLE' &&
                    grant.effect === 'ALLOW' &&
                    keys.includes(grant.permissionKey) &&
                    Date.parse(grant.effectiveFrom) <= now &&
                    (!grant.effectiveTo || Date.parse(grant.effectiveTo) > now),
                )
                .map((grant) => grant.sourceId),
            ),
          ];
          const identity = identities.find(
            (entry) => entry.id === member.userId,
          );
          return {
            userId: member.userId,
            displayName: identity?.displayName || member.userId,
            status: member.status,
            roles,
            permissionCount: keys.length,
          };
        }),
      );
      return { members };
    },
    async audit(context: RequestContext): Promise<SetupAudit> {
      await permissions.requirePermission(context, 'configurations:read');
      await workspace(context);
      const canReadRoles = (await permissions.evaluate(context, 'roles:read'))
        .allowed;
      const events = (await store.list<AuditRecord>('auditRecords'))
        .filter(
          (row) =>
            row.workspaceId === context.activeWorkspaceId &&
            row.tenantId === context.tenantId &&
            (row.eventType.startsWith('Configuration') ||
              (canReadRoles && row.eventType === 'PermissionSetAssigned')),
        )
        .slice(-100)
        .map((row) => ({
          id: row.id,
          eventType: row.eventType,
          actorId: row.actorId,
          aggregateType: row.aggregateType,
          aggregateId: row.aggregateId,
          createdAt: row.createdAt,
        }));
      return { events };
    },
    async platform(context: RequestContext) {
      await platform.require(context);
      return credentialInventory(dependencies.environment());
    },
  };
}

export async function getSetupReaders() {
  const { trust, trustStore } = await import('./trust-app');
  return createSetupReaders({
    store: trustStore,
    permissions: trust.permissions,
    platform: new PlatformAdministrationService(trustStore),
    environment: () => process.env,
  });
}
