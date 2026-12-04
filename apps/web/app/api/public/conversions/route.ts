import { withMarketing } from '../../../../lib/marketing-app';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      (origin && origin !== new URL(request.url).origin)
    )
      return Response.json({ error: 'ORIGIN_DENIED' }, { status: 403 });
    if (Number(request.headers.get('content-length') ?? 0) > 12000)
      return new Response(null, { status: 413 });
    const result = await withMarketing(async (service) =>
      service.conversion(await request.json()),
    );
    return Response.json(result, {
      status: 202,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error &&
          error.message === 'MARKETING_CONFIGURATION_REQUIRED'
            ? 'ENQUIRIES_UNAVAILABLE'
            : 'SUBMISSION_DENIED',
      },
      {
        status:
          error instanceof Error &&
          error.message === 'MARKETING_CONFIGURATION_REQUIRED'
            ? 503
            : 400,
      },
    );
  }
}
