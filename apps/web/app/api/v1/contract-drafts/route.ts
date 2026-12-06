import { agreements, authorizedContextForRoute, errorResponse } from '../../../../lib/trust-app';
export async function POST(request: Request, { params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    const resolvedparams = await params;
    try {
        const context = await authorizedContextForRoute(request);
        const body = await request.json();
        return Response.json(await agreements.authoring.createDraft(context, body.contractId, body.templateVersionId, body.contentReference, body.content), { status: 201 });
    }
    catch (error) {
        return errorResponse(error);
    }
}
