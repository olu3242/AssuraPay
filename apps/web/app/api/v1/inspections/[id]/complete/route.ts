import {completion,errorResponse,authorizedContextForRoute} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const b=await r.json();return Response.json(await completion.inspections.complete(await authorizedContextForRoute(r),{id:params.id,findings:b.findings}))}catch(e){return errorResponse(e)}
}
