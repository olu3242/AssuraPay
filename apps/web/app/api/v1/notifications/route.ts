import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../lib/trust-app';

export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(
      (
        await trustStore.list<{
          workspaceId: string;
          recipientIdentityId: string;
        }>('notifications')
      )
        .filter(
          (row) =>
            row.workspaceId === context.activeWorkspaceId &&
            row.recipientIdentityId === context.actorUserId,
        )
        .slice(-100),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
