import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../lib/trust-app';
import { personaWorkspacesFor } from '../../../../lib/persona-workspaces';
import { configurations } from '../../../../lib/configuration-app';
export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    const permissionKeys = await trust.permissions.effectiveKeys(context);
    const branding = context.activeWorkspaceId
      ? (await configurations.effective(context, 'brand')).map(
          (row) => row.payload,
        )
      : [];
    return Response.json(
      {
        permissionKeys,
        workspaces: personaWorkspacesFor(permissionKeys).map((row) => row.id),
        branding,
        performanceTemplates:
          context.activeWorkspaceId &&
          permissionKeys.includes('performance-blueprints:create')
            ? (await configurations.effective(context, 'performance')).map(
                (row) => ({ id: row.id, name: row.name, ...row.payload }),
              )
            : [],
        agreementTemplates:
          context.activeWorkspaceId &&
          permissionKeys.includes('contract-drafts:create')
            ? (
                await trustStore.list<{
                  id: string;
                  workspaceId: string;
                  templateKey: string;
                  status: string;
                }>('templateVersions')
              )
                .filter(
                  (row) =>
                    row.workspaceId === context.activeWorkspaceId &&
                    row.status === 'PUBLISHED',
                )
                .map((row) => ({ id: row.id, name: row.templateKey }))
            : [],
        layouts: context.activeWorkspaceId
          ? (await configurations.effective(context, 'layout')).map(
              (row) => row.payload,
            )
          : [],
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
