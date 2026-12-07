import {errorResponse,authorizedContextForRoute,treasury} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const b=await r.json();return Response.json(await treasury.disputes.submitEvidence(await authorizedContextForRoute(r),{disputeId:params.id,reference:b.reference,description:b.description}),{status:201})}catch(e){return errorResponse(e)}
}
