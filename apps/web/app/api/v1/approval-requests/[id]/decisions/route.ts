import {
  agreements,
  errorResponse,
  authorizedContextForRoute,
} from '../../../../../../lib/trust-app';
import { approvalRoles } from '../../../../../../lib/approval-authority';
export async function POST(r: Request, { params }: { params: { id: string } }) {
  try {
    const b = await r.json();
    const context = await authorizedContextForRoute(r);
    return Response.json(
      await agreements.approvals.decide(
        context,
        params.id,
        b.decision,
        b.conditions ?? [],
        await approvalRoles(context),
      ),
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
