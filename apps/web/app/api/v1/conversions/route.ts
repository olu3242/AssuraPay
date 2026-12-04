import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../lib/trust-app';

export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    const leads = (
      await trustStore.list<{ workspaceId: string; intent: string }>(
        'marketingLeads',
      )
    ).filter((row) => row.workspaceId === context.activeWorkspaceId);
    const events = (
      await trustStore.list<{ workspaceId: string; event: string }>(
        'conversionEvents',
      )
    ).filter((row) => row.workspaceId === context.activeWorkspaceId);
    return Response.json({
      leadCount: leads.length,
      events: events.reduce<Record<string, number>>(
        (all, row) => ({ ...all, [row.event]: (all[row.event] ?? 0) + 1 }),
        {},
      ),
      leads,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
