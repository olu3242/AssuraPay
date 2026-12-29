import {errorResponse,governance,authorizedContextForRoute} from '../../../../../../lib/trust-app';
export async function POST(request:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{return Response.json(await governance.dod.evaluate(await authorizedContextForRoute(request),params.id,await request.json()),{status:201});}catch(error){return errorResponse(error)}
}
