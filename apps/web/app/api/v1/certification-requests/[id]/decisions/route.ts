import {errorResponse,governance,authorizedContextForRoute} from '../../../../../../lib/trust-app';
export async function POST(request:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const body=await request.json();return Response.json(await governance.certifications.decide(await authorizedContextForRoute(request),params.id,body.decision,body.rationale,body.evidenceReferences??[]),{status:201});}catch(error){return errorResponse(error)}
}
