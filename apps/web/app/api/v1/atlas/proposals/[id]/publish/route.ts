import {errorResponse,authorizedContextForRoute} from '../../../../../../../lib/trust-app';import {getAtlas} from '../../../../../../../lib/agent-runtime-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{return Response.json(await getAtlas().publish(await authorizedContextForRoute(r),params.id))}catch(e){return errorResponse(e)}
}
