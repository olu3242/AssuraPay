import {completion,errorResponse,authorizedContextForRoute} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const b=await r.json();return Response.json(await completion.changes.decide(await authorizedContextForRoute(r),{changeRequestId:params.id,decision:b.decision,rationale:b.rationale}))}catch(e){return errorResponse(e)}
}
