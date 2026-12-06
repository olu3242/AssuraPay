import type { RequestContext } from '@assurapay/shared';
import { trust, trustStore } from './trust-app';

/** Approval roles are read from effective server-side grants, never a caller's form fields. */
export async function approvalRoles(context: RequestContext): Promise<string[]> {
  const keys = new Set(await trust.permissions.effectiveKeys(context));
  const now = Date.now();
  const grants = await trustStore.list<{ userId: string; workspaceId?: string; sourceType: string; sourceId: string; permissionKey: string; revokedAt?: string; effectiveFrom: string; effectiveTo?: string }>('permissionGrants');
  return [...new Set(grants.filter((grant) => grant.userId === context.actorUserId && (!grant.workspaceId || grant.workspaceId === context.activeWorkspaceId) && grant.sourceType === 'ROLE' && !grant.revokedAt && Date.parse(grant.effectiveFrom) <= now && (!grant.effectiveTo || Date.parse(grant.effectiveTo) > now) && keys.has(grant.permissionKey)).map((grant) => grant.sourceId))];
}
