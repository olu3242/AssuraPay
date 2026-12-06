import {errorResponse,readiness,authorizedContextForRoute} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{return Response.json(await readiness.paymentTriggers.evaluate(await authorizedContextForRoute(r),params.id,await r.json()))}catch(e){return errorResponse(e)}
}
