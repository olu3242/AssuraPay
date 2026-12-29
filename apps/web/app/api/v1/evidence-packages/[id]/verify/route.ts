import {
  errorResponse,
  orchestration,
  authorizedContextForRoute,
} from '../../../../../../lib/trust-app';

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const context = await authorizedContextForRoute(request);
    const { id } = await props.params;
    const body = await request.json().catch(() => null);
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 2 ||
      !Object.hasOwn(body, 'decision') ||
      !Object.hasOwn(body, 'notes')
    )
      throw new Error('EVIDENCE_REVIEW_INVALID');
    return Response.json(
      await orchestration.evidence.verify(context, {
        id,
        decision: body.decision,
        notes: body.notes,
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
