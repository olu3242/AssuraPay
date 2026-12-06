import {errorResponse,orchestration,authorizedContextForRoute} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const b=await r.json();return Response.json(await orchestration.quality.assignRootCause(await authorizedContextForRoute(r),{id:params.id,rootCause:b.rootCause}))}catch(e){return errorResponse(e)}
}
