import {
  authorizedContextForRoute,
  errorResponse,
  trustStore,
  trust,
} from '../../../../lib/trust-app';
import { RECORD_TYPES } from '../../../../lib/record-reads';
export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request),
      held = new Set(await trust.permissions.effectiveKeys(context));
    const query = (new URL(request.url).searchParams.get('q') ?? '')
      .trim()
      .toLowerCase();
    if (query.length < 2 || query.length > 100) return Response.json([]);
    const results = [];
    for (const type of RECORD_TYPES) {
      if (!held.has(type.permissionKey)) continue;
      for (const row of await trustStore.list<{
        id: string;
        workspaceId: string;
        title?: string;
        name?: string;
        contractNumber?: string;
      }>(type.collection)) {
        if (row.workspaceId !== context.activeWorkspaceId) continue;
        const label = row.title ?? row.name ?? row.contractNumber ?? row.id;
        if ((label + ' ' + row.id).toLowerCase().includes(query))
          results.push({
            id: row.id,
            title: label,
            type: type.title,
            href: '/records/' + type.id + '/' + encodeURIComponent(row.id),
          });
        if (results.length >= 30) break;
      }
      if (results.length >= 30) break;
    }
    return Response.json(results);
  } catch (error) {
    return errorResponse(error);
  }
}
