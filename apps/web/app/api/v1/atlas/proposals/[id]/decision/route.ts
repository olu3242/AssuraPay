import {errorResponse,authorizedContextForRoute} from '../../../../../../../lib/trust-app';import {getAtlas} from '../../../../../../../lib/agent-runtime-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const b=await r.json();return Response.json(await getAtlas().decide(await authorizedContextForRoute(r),params.id,b.decision))}catch(e){return errorResponse(e)}
}
