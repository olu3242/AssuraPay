import {errorResponse,authorizedContextForRoute,settlement} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{return Response.json(await settlement.funding.releaseReservation(await authorizedContextForRoute(r),params.id))}catch(e){return errorResponse(e)}
}
