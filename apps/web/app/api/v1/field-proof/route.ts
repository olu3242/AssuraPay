import {
  authorizedContextForRoute,
  errorResponse,
} from '../../../../lib/trust-app';
import { trustStore } from '../../../../lib/persistence';
import {
  captureFieldProof,
  sandboxTracking,
  listFieldProofChoices,
} from '../../../../lib/field-proof';
import { privateFieldStorage } from '../../../../lib/private-field-storage';

async function boundedBody(request: Request) {
  if (!request.body) throw new Error('FIELD_PROOF_INPUT_INVALID');
  const reader = request.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 3_000_000) {
      await reader.cancel();
      throw new Error('FIELD_PROOF_PHOTO_INVALID');
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new Error('FIELD_PROOF_INPUT_INVALID');
  }
}
export async function POST(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    if (Number(request.headers.get('content-length') || 0) > 3_000_000)
      return Response.json(
        { error: 'FIELD_PROOF_PHOTO_INVALID' },
        { status: 413 },
      );
    const result = await captureFieldProof(
      trustStore,
      privateFieldStorage(),
      sandboxTracking(process.env),
      context,
      await boundedBody(request),
    );
    return Response.json(result, {
      status: 201,
      headers: { 'cache-control': 'private, no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    const context = await authorizedContextForRoute(request);
    return Response.json(await listFieldProofChoices(trustStore, context), {
      headers: { 'cache-control': 'private, no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
