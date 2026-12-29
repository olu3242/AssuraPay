import {errorResponse,orchestration,authorizedContextForRoute} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const b=await r.json();return Response.json(await orchestration.workspaces.suspend(await authorizedContextForRoute(r),{id:params.id,reason:b.reason}))}catch(e){return errorResponse(e)}
}
