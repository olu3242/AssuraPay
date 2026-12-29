import {errorResponse,authorizedContextForRoute,treasury} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{return Response.json(await treasury.disputes.close(await authorizedContextForRoute(r),params.id))}catch(e){return errorResponse(e)}
}
