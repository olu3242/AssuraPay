import {errorResponse,authorizedContextForRoute} from '../../../../../../lib/trust-app';import {getAtlas} from '../../../../../../lib/agent-runtime-app';export async function GET(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const f=await getAtlas().get(await authorizedContextForRoute(r),params.id);return f?Response.json(f):Response.json({error:'ATLAS_PROPOSAL_NOT_FOUND'},{status:404})}catch(e){return errorResponse(e)}
}
